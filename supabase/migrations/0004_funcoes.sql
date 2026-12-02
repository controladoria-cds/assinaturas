-- Funcoes de apoio (schema termos): so service role (Edge), exceto gerar_chave_agente e ip_coincide_dono (staff logado).
set search_path = termos;

create or replace function termos.registrar_auditoria(p_doc uuid, p_ator text, p_evento text, p_detalhe jsonb default '{}', p_ip text default null)
returns void language sql security definer set search_path = termos as
$$ insert into termos.auditoria (documento_id, ator, evento, detalhe, ip) values (p_doc, p_ator, p_evento, coalesce(p_detalhe, '{}'), p_ip) $$;

-- Libera quem pode assinar agora e devolve so os recem-liberados (para convidar).
-- Paralela: todos. Sequencial: o menor `ordem` ainda nao assinado (empate = mesmo grupo).
create or replace function termos.liberar_proximo(p_doc uuid) returns setof uuid language plpgsql security definer set search_path = termos as $$
declare v_ordem text; v_min int;
begin
  select d.ordem into v_ordem from termos.documentos d where d.id = p_doc;
  select min(s.ordem) into v_min from termos.signatarios s where s.documento_id = p_doc and s.estado in ('aguardando', 'liberado');
  return query
    with u as (
      update termos.signatarios s set estado = 'liberado', convidado_em = now()
      where s.documento_id = p_doc and s.estado = 'aguardando' and (v_ordem = 'paralela' or s.ordem = v_min)
      returning s.id)
    select u.id from u;
end $$;

-- true so na transicao pendente -> concluido (evita finalizar duas vezes).
create or replace function termos.fechar_documento_se_completo(p_doc uuid) returns boolean language plpgsql security definer set search_path = termos as $$
begin
  update termos.documentos d set status = 'concluido'
  where d.id = p_doc and d.status = 'pendente'
    and exists (select 1 from termos.signatarios s where s.documento_id = p_doc)
    and not exists (select 1 from termos.signatarios s where s.documento_id = p_doc and s.estado <> 'assinado');
  return found;
end $$;

-- Incremento atomico de tentativa; null = sem tentativas (limite 5), expirado ou usado.
create or replace function termos.otp_tentar(p_otp uuid) returns smallint language sql security definer set search_path = termos as
$$ update termos.otps set tentativas = tentativas + 1
   where id = p_otp and not usado and tentativas < 5 and expira_em > now() returning tentativas $$;

-- Assinatura + otp usado + estado + auditoria + liberar + fechar: uma transacao so.
create or replace function termos.registrar_assinatura(p_signatario uuid, p_otp uuid, p_hash text, p_ip text, p_ua text, p_dados jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = termos as $$
declare v_s termos.signatarios; v_d termos.documentos; v_lib uuid[]; v_fim boolean;
begin
  select * into v_s from termos.signatarios where id = p_signatario for update;
  select * into v_d from termos.documentos where id = v_s.documento_id for update;
  if v_d.status <> 'pendente' or v_s.estado <> 'liberado' then raise exception 'estado_invalido'; end if;
  insert into termos.assinaturas (signatario_id, documento_id, hash_documento, ip, user_agent, codigo_verificacao, dados)
  values (v_s.id, v_d.id, p_hash, p_ip, p_ua, v_d.codigo_verificacao, coalesce(p_dados, '{}'));
  update termos.otps set usado = true where id = p_otp;
  update termos.signatarios set estado = 'assinado' where id = v_s.id;
  perform termos.registrar_auditoria(v_d.id, v_s.nome, 'assinado', jsonb_build_object('signatario_id', v_s.id, 'hash_documento', p_hash), p_ip);
  select coalesce(array_agg(x), '{}') into v_lib from termos.liberar_proximo(v_d.id) x;
  v_fim := termos.fechar_documento_se_completo(v_d.id);
  return jsonb_build_object('liberados', to_jsonb(v_lib), 'concluido', v_fim);
end $$;

-- Recusa encerra o documento (exige OTP valido, ja checado pela Edge; aqui so consome).
create or replace function termos.registrar_recusa(p_signatario uuid, p_motivo text, p_ip text, p_otp uuid default null) returns void language plpgsql security definer set search_path = termos as $$
declare v_s termos.signatarios; v_d termos.documentos;
begin
  if length(btrim(coalesce(p_motivo, ''))) = 0 then raise exception 'motivo_obrigatorio'; end if;
  select * into v_s from termos.signatarios where id = p_signatario for update;
  select * into v_d from termos.documentos where id = v_s.documento_id for update;
  if v_d.status <> 'pendente' or v_s.estado <> 'liberado' then raise exception 'estado_invalido'; end if;
  update termos.otps set usado = true where id = p_otp;
  update termos.signatarios set estado = 'recusado' where id = v_s.id;
  update termos.documentos set status = 'recusado' where id = v_d.id;
  perform termos.registrar_auditoria(v_d.id, v_s.nome, 'recusado', jsonb_build_object('signatario_id', v_s.id, 'motivo', btrim(p_motivo)), p_ip);
end $$;

-- Expira pendentes com prazo vencido (Brasilia). Edge chama ao abrir link; pode ir no pg_cron.
create or replace function termos.expirar_documentos() returns int language plpgsql security definer set search_path = termos as $$
declare v int;
begin
  with u as (
    update termos.documentos set status = 'expirado'
    where status = 'pendente' and prazo < (now() at time zone 'America/Sao_Paulo')::date returning id),
  a as (
    insert into termos.auditoria (documento_id, ator, evento) select id, 'sistema', 'expirado' from u returning 1)
  select count(*) into v from a;
  return v;
end $$;

-- Staff gera a chave do agente local; devolve o texto UMA vez, guarda so o SHA-256. Gerar outra invalida a anterior.
create or replace function termos.gerar_chave_agente() returns text language plpgsql security definer set search_path = termos as $$
declare v_chave text := 'tt_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not termos.eh_staff() then raise exception 'sem_permissao'; end if;
  insert into termos.agentes (dono, chave_hash) values (auth.uid(), encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'))
  on conflict (dono) do update set chave_hash = excluded.chave_hash;
  return v_chave;
end $$;

-- Alerta (nao impede): signatarios cujo IP de assinatura coincide com o IP de uma acao do dono neste documento.
-- Rede interna compartilhada gera falso positivo.
create or replace function termos.ip_coincide_dono(p_documento uuid) returns table (signatario_id uuid) language plpgsql stable security definer set search_path = termos as $$
begin
  if not termos.eh_staff() or not exists (select 1 from termos.documentos d where d.id = p_documento and d.dono = auth.uid()) then
    raise exception 'sem_permissao';
  end if;
  return query
    select distinct a.signatario_id from termos.assinaturas a
    where a.documento_id = p_documento and a.ip is not null
      and exists (select 1 from termos.auditoria u
                  where u.documento_id = p_documento and u.ip = a.ip
                    and u.evento in ('enviado', 'lembrete', 'cancelado'));
end $$;

revoke execute on all functions in schema termos from public, anon, authenticated;
grant execute on function termos.eh_staff(), termos.eh_admin(), termos.gerar_chave_agente(), termos.ip_coincide_dono(uuid) to authenticated;
grant execute on all functions in schema termos to service_role;
alter default privileges in schema termos revoke execute on functions from public;
reset search_path;
