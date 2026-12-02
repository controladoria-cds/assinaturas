-- GERADO: concatenacao de migrations/0001..0004. Cole no SQL Editor do Supabase (idempotente). Isola tudo no schema termos.
-- Depois: Dashboard > Settings > API > Exposed schemas: adicionar termos.

-- ==== 0001_schema.sql ====
-- Termos de Treinamento: schema proprio `termos`. Nada novo em `public` (o projeto e compartilhado com controle-saida-mi).
-- Idempotente: pode rodar de novo. Nunca faz drop fora de `termos`.
-- O controle-saida-mi aplicou SQL pelo editor, sem historico de migrations: use `supabase db push` so se o usuario aceitar;
-- o caminho padrao e colar supabase/instalar_no_editor.sql no SQL Editor.
-- Liberar um usuario:  update termos.perfis_termos set staff = true [, admin = true] where github_login = '...';
create schema if not exists termos;
set search_path = termos;

grant usage on schema termos to anon, authenticated, service_role;

create table if not exists termos.perfis_termos (
  id uuid primary key references auth.users(id) on delete cascade,
  github_login text,
  nome text,
  staff boolean not null default false,
  admin boolean not null default false
);

-- Gatilho em auth.users e o unico objeto fora de `termos`. Nome unico; nunca falha o login de ninguem
-- (usuario do controle-saida-mi ganha so uma linha staff=false aqui).
create or replace function termos.novo_usuario() returns trigger language plpgsql security definer set search_path = termos as $$
begin
  begin
    insert into termos.perfis_termos (id, github_login, nome)
    values (new.id, new.raw_user_meta_data->>'user_name',
            coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'user_name'))
    on conflict do nothing;
  exception when others then
    raise warning 'termos.novo_usuario: %', sqlerrm;
  end;
  return new;
end $$;
drop trigger if exists termos_novo_usuario on auth.users;
create trigger termos_novo_usuario after insert on auth.users for each row execute function termos.novo_usuario();

-- Quem ja existia (ex.: usuarios do controle) ganha perfil sem staff.
insert into termos.perfis_termos (id, github_login, nome)
select id, raw_user_meta_data->>'user_name',
       coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', raw_user_meta_data->>'user_name')
from auth.users on conflict do nothing;

create table if not exists termos.modelos_termo (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  versao int not null,
  corpo text not null,
  hash text not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (nome, versao)
);

create table if not exists termos.lotes (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null references termos.perfis_termos(id),
  modelo_id uuid references termos.modelos_termo(id),
  titulo text not null,
  criado_em timestamptz not null default now()
);

create table if not exists termos.documentos (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null references termos.perfis_termos(id),
  titulo text not null,
  arquivo_path text not null,
  hash_sha256 text not null check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  tamanho bigint,
  ordem text not null default 'sequencial' check (ordem in ('sequencial', 'paralela')),
  prazo date,
  tags text[] not null default '{}',
  enviar_para text[] not null default '{}',
  status text not null default 'rascunho'
    check (status in ('rascunho', 'pendente', 'concluido', 'recusado', 'cancelado', 'expirado')),
  codigo_verificacao text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  pdf_final_path text,
  criado_em timestamptz not null default now(),
  modelo_id uuid references termos.modelos_termo(id),
  lote_id uuid references termos.lotes(id)
);
create index if not exists documentos_dono_status_ix on termos.documentos (dono, status);
create index if not exists documentos_hash_ix on termos.documentos (hash_sha256);

create table if not exists termos.signatarios (
  id uuid primary key default gen_random_uuid(),
  documento_id uuid not null references termos.documentos(id) on delete cascade,
  ordem int not null default 1,
  nome text not null,
  cpf text,
  email text not null,
  token_hash text unique,           -- so existe depois de `enviar`
  pagina int,
  x real, y real,                   -- pontos PDF, origem no canto superior esquerdo da pagina
  w real not null default 166,
  h real not null default 41,
  estado text not null default 'aguardando' check (estado in ('aguardando', 'liberado', 'assinado', 'recusado')),
  convidado_em timestamptz,
  lembrete_em timestamptz
);
create index if not exists signatarios_documento_ix on termos.signatarios (documento_id);

create table if not exists termos.otps (
  id uuid primary key default gen_random_uuid(),
  signatario_id uuid not null references termos.signatarios(id) on delete cascade,
  codigo_hash text not null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '10 minutes',
  tentativas smallint not null default 0,
  usado boolean not null default false,
  ip text,
  user_agent text
);
create index if not exists otps_sig_ix on termos.otps (signatario_id, criado_em desc);

create table if not exists termos.assinaturas (
  id uuid primary key default gen_random_uuid(),
  signatario_id uuid not null unique references termos.signatarios(id) on delete restrict,
  documento_id uuid not null references termos.documentos(id) on delete restrict,
  hash_documento text not null,
  ip text,
  user_agent text,
  assinado_em timestamptz not null default now(),
  codigo_verificacao text not null,
  dados jsonb not null default '{}'
);

create table if not exists termos.auditoria (
  id bigint generated always as identity primary key,
  documento_id uuid,                -- sem FK: o registro sobrevive a tudo
  ator text not null,
  evento text not null,
  detalhe jsonb not null default '{}',
  ip text,
  criado_em timestamptz not null default now()
);
create index if not exists auditoria_doc_ix on termos.auditoria (documento_id, criado_em);

create table if not exists termos.fila_email (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null references termos.perfis_termos(id),
  para text not null,
  assunto text not null,
  corpo text not null,
  anexo_path text,
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  erro text
);
create index if not exists fila_email_pendente_ix on termos.fila_email (dono, criado_em) where enviado_em is null;

create table if not exists termos.agentes (
  dono uuid primary key references termos.perfis_termos(id) on delete cascade,
  chave_hash text not null
);

-- Imutabilidade: nem service role escapa (gatilho roda para todos os papeis).
create or replace function termos.bloquear_alteracao() returns trigger language plpgsql set search_path = termos as $$
begin
  raise exception 'Registro imutavel: % em %', tg_op, tg_table_name;
end $$;

drop trigger if exists assinaturas_imutavel on termos.assinaturas;
create trigger assinaturas_imutavel before update or delete on termos.assinaturas for each row execute function termos.bloquear_alteracao();
drop trigger if exists assinaturas_sem_truncate on termos.assinaturas;
create trigger assinaturas_sem_truncate before truncate on termos.assinaturas for each statement execute function termos.bloquear_alteracao();
drop trigger if exists auditoria_imutavel on termos.auditoria;
create trigger auditoria_imutavel before update or delete on termos.auditoria for each row execute function termos.bloquear_alteracao();
drop trigger if exists auditoria_sem_truncate on termos.auditoria;
create trigger auditoria_sem_truncate before truncate on termos.auditoria for each statement execute function termos.bloquear_alteracao();
drop trigger if exists modelos_sem_delete on termos.modelos_termo;
create trigger modelos_sem_delete before delete on termos.modelos_termo for each row execute function termos.bloquear_alteracao();
drop trigger if exists modelos_sem_truncate on termos.modelos_termo;
create trigger modelos_sem_truncate before truncate on termos.modelos_termo for each statement execute function termos.bloquear_alteracao();

-- Modelo: versao e hash automaticos; depois de criado so `ativo` muda.
create or replace function termos.modelo_antes_insert() returns trigger language plpgsql set search_path = termos as $$
begin
  new.versao := coalesce((select max(versao) from termos.modelos_termo where nome = new.nome), 0) + 1;
  new.hash := encode(sha256(convert_to(new.corpo, 'UTF8')), 'hex');
  return new;
end $$;
drop trigger if exists modelos_versao on termos.modelos_termo;
create trigger modelos_versao before insert on termos.modelos_termo for each row execute function termos.modelo_antes_insert();

create or replace function termos.modelo_antes_update() returns trigger language plpgsql set search_path = termos as $$
begin
  if (to_jsonb(new) - 'ativo') is distinct from (to_jsonb(old) - 'ativo') then
    raise exception 'Modelo e imutavel: crie uma versao nova';
  end if;
  return new;
end $$;
drop trigger if exists modelos_so_ativo on termos.modelos_termo;
create trigger modelos_so_ativo before update on termos.modelos_termo for each row execute function termos.modelo_antes_update();

-- Staff (papel 'authenticated') nao muda status nem o conteudo de documento ja enviado; isso e da Edge (service role).
create or replace function termos.documento_congelar() returns trigger language plpgsql set search_path = termos as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'INSERT' then
      if new.status <> 'rascunho' or new.pdf_final_path is not null then
        raise exception 'Documento novo deve ser rascunho';
      end if;
      new.codigo_verificacao := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
    else
      if new.status is distinct from old.status
         or (new.dono, new.codigo_verificacao, new.pdf_final_path) is distinct from (old.dono, old.codigo_verificacao, old.pdf_final_path) then
        raise exception 'Status e campos de controle so mudam pelo servidor';
      end if;
      if old.status <> 'rascunho'
         and (new.titulo, new.arquivo_path, new.hash_sha256, new.ordem, new.prazo) is distinct from (old.titulo, old.arquivo_path, old.hash_sha256, old.ordem, old.prazo) then
        raise exception 'Documento ja enviado: conteudo congelado';
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists documentos_congelar on termos.documentos;
create trigger documentos_congelar before insert or update on termos.documentos for each row execute function termos.documento_congelar();

-- Staff nao escolhe estado nem token: so a Edge (service role) mexe nisso.
create or replace function termos.signatario_forcar_estado() returns trigger language plpgsql set search_path = termos as $$
begin
  if auth.role() = 'authenticated' then
    new.estado := 'aguardando';
    new.token_hash := null;
  end if;
  return new;
end $$;
drop trigger if exists signatarios_forcar_estado on termos.signatarios;
create trigger signatarios_forcar_estado before insert or update on termos.signatarios for each row execute function termos.signatario_forcar_estado();

-- ==== 0002_rls.sql ====
-- RLS em tudo (schema termos). Edge usa service role (ignora RLS, mas nao os gatilhos).
-- Precisa: Dashboard > Settings > API > Exposed schemas: adicionar `termos`.
set search_path = termos;

create or replace function termos.eh_staff() returns boolean language sql stable security definer set search_path = termos as
$$ select coalesce((select staff from termos.perfis_termos where id = auth.uid()), false) $$;
create or replace function termos.eh_admin() returns boolean language sql stable security definer set search_path = termos as
$$ select coalesce((select admin and staff from termos.perfis_termos where id = auth.uid()), false) $$;

alter table termos.perfis_termos enable row level security;
alter table termos.documentos enable row level security;
alter table termos.signatarios enable row level security;
alter table termos.otps enable row level security;
alter table termos.assinaturas enable row level security;
alter table termos.auditoria enable row level security;
alter table termos.modelos_termo enable row level security;
alter table termos.lotes enable row level security;
alter table termos.fila_email enable row level security;
alter table termos.agentes enable row level security;

revoke all on all tables in schema termos from anon, authenticated;
grant select on termos.perfis_termos, termos.assinaturas, termos.auditoria to authenticated;
grant select, insert, update, delete on termos.documentos, termos.signatarios, termos.lotes to authenticated;
grant select, insert, update on termos.modelos_termo to authenticated;
-- sem `corpo`: o corpo guarda OTP e links de assinatura
grant select (id, dono, para, assunto, anexo_path, criado_em, enviado_em, erro) on termos.fila_email to authenticated;
grant select (dono) on termos.agentes to authenticated;
-- otps: sem politica nem grant
grant all on all tables in schema termos to service_role;
grant all on all sequences in schema termos to service_role;
-- tabelas futuras: nada para anon/authenticated sem grant explicito; service_role sempre
alter default privileges in schema termos revoke all on tables from anon, authenticated;
alter default privileges in schema termos grant all on tables to service_role;
alter default privileges in schema termos grant all on sequences to service_role;

drop policy if exists perfis_ler on termos.perfis_termos;
create policy perfis_ler on termos.perfis_termos for select to authenticated using (id = auth.uid() or termos.eh_admin());

drop policy if exists docs_ler on termos.documentos;
create policy docs_ler on termos.documentos for select to authenticated using (termos.eh_staff() and (dono = auth.uid() or termos.eh_admin()));
drop policy if exists docs_inserir on termos.documentos;
create policy docs_inserir on termos.documentos for insert to authenticated with check (termos.eh_staff() and dono = auth.uid());
drop policy if exists docs_alterar on termos.documentos;
create policy docs_alterar on termos.documentos for update to authenticated
  using (termos.eh_staff() and (dono = auth.uid() or termos.eh_admin())) with check (termos.eh_staff() and (dono = auth.uid() or termos.eh_admin()));
drop policy if exists docs_apagar on termos.documentos;
create policy docs_apagar on termos.documentos for delete to authenticated
  using (termos.eh_staff() and (dono = auth.uid() or termos.eh_admin()) and status = 'rascunho');

-- subconsultas a documentos ja passam pela RLS de documentos
drop policy if exists sig_ler on termos.signatarios;
create policy sig_ler on termos.signatarios for select to authenticated using (exists (select 1 from termos.documentos d where d.id = documento_id));
drop policy if exists sig_escrever on termos.signatarios;
create policy sig_escrever on termos.signatarios for all to authenticated
  using (exists (select 1 from termos.documentos d where d.id = documento_id and d.status = 'rascunho'))
  with check (exists (select 1 from termos.documentos d where d.id = documento_id and d.status = 'rascunho'));

drop policy if exists ass_ler on termos.assinaturas;
create policy ass_ler on termos.assinaturas for select to authenticated using (exists (select 1 from termos.documentos d where d.id = documento_id));
drop policy if exists aud_ler on termos.auditoria;
create policy aud_ler on termos.auditoria for select to authenticated
  using ((documento_id is not null and exists (select 1 from termos.documentos d where d.id = documento_id)) or termos.eh_admin());

drop policy if exists mod_ler on termos.modelos_termo;
create policy mod_ler on termos.modelos_termo for select to authenticated using (termos.eh_staff());
drop policy if exists mod_criar on termos.modelos_termo;
create policy mod_criar on termos.modelos_termo for insert to authenticated with check (termos.eh_staff());
drop policy if exists mod_alterar on termos.modelos_termo;
create policy mod_alterar on termos.modelos_termo for update to authenticated using (termos.eh_staff()) with check (termos.eh_staff());

drop policy if exists lotes_todos on termos.lotes;
create policy lotes_todos on termos.lotes for all to authenticated
  using (termos.eh_staff() and (dono = auth.uid() or termos.eh_admin())) with check (termos.eh_staff() and dono = auth.uid());

drop policy if exists fila_ler on termos.fila_email;
create policy fila_ler on termos.fila_email for select to authenticated using (dono = auth.uid() or termos.eh_admin());
drop policy if exists agentes_ler on termos.agentes;
create policy agentes_ler on termos.agentes for select to authenticated using (dono = auth.uid());

-- ==== 0003_storage.sql ====
-- Bucket privado `termos` (o controle-saida-mi nao usa Storage; sem colisao). Policies com prefixo termos_.
-- Caminhos: <uid>/<documento_id>/original.pdf e final.pdf. Signatario nunca acessa direto (URL assinada pela Edge).
set search_path = termos;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('termos', 'termos', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 20971520, allowed_mime_types = array['application/pdf'];

drop policy if exists termos_alterar on storage.objects; -- nao existe mais: staff nao sobrescreve arquivo
drop policy if exists termos_ler on storage.objects;
create policy termos_ler on storage.objects for select to authenticated
  using (bucket_id = 'termos' and termos.eh_staff() and ((storage.foldername(name))[1] = auth.uid()::text or termos.eh_admin()));
drop policy if exists termos_criar on storage.objects;
create policy termos_criar on storage.objects for insert to authenticated
  with check (bucket_id = 'termos' and termos.eh_staff() and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists termos_apagar on storage.objects;
create policy termos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'termos' and termos.eh_staff() and (storage.foldername(name))[1] = auth.uid()::text);

-- ==== 0004_funcoes.sql ====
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
