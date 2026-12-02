-- Teste de imutabilidade, RLS e fluxo das funcoes. Falha = exception 'FALHOU: ...'. Fim = notice 'TESTES SQL OK'.
set search_path = termos;
-- Roda: node tests/sql/rodar.mjs (pglite; aplica as migrations 2x)

-- Isolamento: nada nosso em public (projeto compartilhado com o controle-saida-mi).
do $$ begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v', 'S', 'm')) then
    raise exception 'FALHOU: objeto de tabela/sequencia criado em public';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public') then
    raise exception 'FALHOU: funcao criada em public';
  end if;
  if (select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal) <> 1 then raise exception 'FALHOU: so o gatilho termos_novo_usuario em auth.users'; end if;
end $$;

-- Dois usuarios staff (gatilho cria o perfil) e um sem permissao.
insert into auth.users (id, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', '{"user_name":"ana"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"user_name":"beto"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"user_name":"carlos"}');
update perfis_termos set staff = true where github_login in ('ana', 'beto');

do $$ begin
  if (select count(*) from perfis_termos) <> 3 then raise exception 'FALHOU: gatilho de perfil'; end if;
  if (select staff from perfis_termos where github_login = 'carlos') then raise exception 'FALHOU: perfil novo nao pode ser staff'; end if;
end $$;

insert into documentos (id, dono, titulo, arquivo_path, hash_sha256, ordem) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Seq', 'a/1/original.pdf', repeat('a', 64), 'sequencial'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Par', 'a/2/original.pdf', repeat('b', 64), 'paralela'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', 'DoBeto', 'b/3/original.pdf', repeat('c', 64), 'paralela');
insert into signatarios (id, documento_id, ordem, nome, email, estado) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1, 'S1', 's1@x.com', 'aguardando'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 2, 'S2', 's2@x.com', 'aguardando'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 1, 'P1', 'p1@x.com', 'aguardando'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', 1, 'P2', 'p2@x.com', 'aguardando');
update documentos set status = 'pendente';

-- ===== Fluxo sequencial: liberar_proximo, registrar_assinatura, fechar =====
do $$
declare r jsonb; v uuid[];
begin
  select array_agg(x) into v from liberar_proximo('10000000-0000-0000-0000-000000000001') x;
  if v <> array['20000000-0000-0000-0000-000000000001']::uuid[] then raise exception 'FALHOU: sequencial deve liberar so S1'; end if;
  select array_agg(x) into v from liberar_proximo('10000000-0000-0000-0000-000000000001') x;
  if v is not null then raise exception 'FALHOU: liberar duas vezes nao pode repetir'; end if;

  insert into otps (id, signatario_id, codigo_hash) values ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'h');
  r := registrar_assinatura('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', repeat('a', 64), '1.1.1.1', 'ua');
  if r->'liberados' <> '["20000000-0000-0000-0000-000000000002"]'::jsonb or (r->>'concluido')::boolean then
    raise exception 'FALHOU: apos S1 deve liberar S2 sem concluir (%)', r;
  end if;
  begin
    perform registrar_assinatura('20000000-0000-0000-0000-000000000001', null, repeat('a', 64), null, null);
    raise exception 'FALHOU: assinar duas vezes';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  if not (select usado from otps where id = '30000000-0000-0000-0000-000000000001') then raise exception 'FALHOU: otp deveria estar usado'; end if;

  r := registrar_assinatura('20000000-0000-0000-0000-000000000002', null, repeat('a', 64), null, null);
  if not (r->>'concluido')::boolean or (select status from documentos where id = '10000000-0000-0000-0000-000000000001') <> 'concluido' then
    raise exception 'FALHOU: apos S2 documento deve concluir (%)', r;
  end if;
  if (select count(*) from auditoria where evento = 'assinado') <> 2 then raise exception 'FALHOU: auditoria de assinatura'; end if;
end $$;

-- ===== Paralela libera todos; recusa encerra; recusa exige motivo =====
do $$
declare v uuid[];
begin
  select array_agg(x) into v from liberar_proximo('10000000-0000-0000-0000-000000000002') x;
  if array_length(v, 1) <> 2 then raise exception 'FALHOU: paralela deve liberar os dois'; end if;
  begin perform registrar_recusa('20000000-0000-0000-0000-000000000003', '  ', null); raise exception 'FALHOU: motivo vazio';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  insert into otps (id, signatario_id, codigo_hash) values ('30000000-0000-0000-0000-000000000008', '20000000-0000-0000-0000-000000000003', 'h');
  perform registrar_recusa('20000000-0000-0000-0000-000000000003', 'nao concordo', '2.2.2.2', '30000000-0000-0000-0000-000000000008');
  if not (select usado from otps where id = '30000000-0000-0000-0000-000000000008') then raise exception 'FALHOU: recusa deve consumir o otp'; end if;
  if (select status from documentos where id = '10000000-0000-0000-0000-000000000002') <> 'recusado' then raise exception 'FALHOU: recusa deve encerrar'; end if;
  if (select count(*) from assinaturas) <> 2 then raise exception 'FALHOU: recusa nao grava em assinaturas'; end if;
end $$;

-- ===== OTP: 5 tentativas atomicas =====
do $$
declare i int; v smallint;
begin
  insert into otps (id, signatario_id, codigo_hash) values ('30000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000004', 'h');
  for i in 1..5 loop
    v := otp_tentar('30000000-0000-0000-0000-000000000009');
    if v <> i then raise exception 'FALHOU: tentativa % devolveu %', i, v; end if;
  end loop;
  if otp_tentar('30000000-0000-0000-0000-000000000009') is not null then raise exception 'FALHOU: 6a tentativa deveria ser negada'; end if;
end $$;

-- ===== Imutabilidade (como dono do banco: gatilho vale para todos) =====
do $$
declare a uuid; n int;
begin
  select id into a from assinaturas limit 1;
  begin update assinaturas set ip = 'x' where id = a; raise exception 'FALHOU: update em assinaturas';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin delete from assinaturas where id = a; raise exception 'FALHOU: delete em assinaturas';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin truncate assinaturas; raise exception 'FALHOU: truncate em assinaturas';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin delete from documentos where id = '10000000-0000-0000-0000-000000000001'; raise exception 'FALHOU: apagar documento com assinatura';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;

  begin update auditoria set evento = 'x'; raise exception 'FALHOU: update em auditoria';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin delete from auditoria; raise exception 'FALHOU: delete em auditoria';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin truncate auditoria; raise exception 'FALHOU: truncate em auditoria';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  select count(*) into n from auditoria;
  if n = 0 then raise exception 'FALHOU: auditoria vazia'; end if;
end $$;

-- ===== Modelos: versao automatica, imutavel, so `ativo` muda =====
do $$
declare m uuid;
begin
  insert into modelos_termo (nome, corpo, versao, hash) values ('NR-35', 'texto 1', 0, '') returning id into m;
  insert into modelos_termo (nome, corpo, versao, hash) values ('NR-35', 'texto 2', 0, '');
  if (select array_agg(versao order by versao) from modelos_termo where nome = 'NR-35') <> array[1, 2] then raise exception 'FALHOU: versionamento'; end if;
  if (select hash from modelos_termo where id = m) <> encode(sha256('texto 1'::bytea), 'hex') then raise exception 'FALHOU: hash do modelo'; end if;
  update modelos_termo set ativo = false where id = m;
  begin update modelos_termo set corpo = 'alterado' where id = m; raise exception 'FALHOU: corpo mutavel';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin delete from modelos_termo where id = m; raise exception 'FALHOU: delete de modelo';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
end $$;

-- ===== Alerta IP do dono: S1 coincide, S2 nao, assinatura sem IP (nulo) ignorada =====
-- (doc 1: S1 assinou de 1.1.1.1; S2 com ip nulo; doc 3 e do beto)
insert into signatarios (id, documento_id, ordem, nome, email, estado) values ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 3, 'S5', 's5@x.com', 'assinado');
insert into assinaturas (signatario_id, documento_id, hash_documento, ip, codigo_verificacao) values ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', repeat('a', 64), '7.7.7.7', 'X');
select registrar_auditoria('10000000-0000-0000-0000-000000000001', 'ana', 'enviado', '{}', '1.1.1.1');
select registrar_auditoria('10000000-0000-0000-0000-000000000001', 'ana', 'lembrete', '{}', null);
select registrar_auditoria('10000000-0000-0000-0000-000000000001', 'S2', 'otp_emitido', '{}', null);

-- ===== RLS: usuario 'ana' (staff) =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false), set_config('request.jwt.claim.role', 'authenticated', false);
set role authenticated;
do $$
declare n int;
begin
  select count(*) into n from documentos;
  if n <> 2 then raise exception 'FALHOU: ana deve ver 2 docs, viu %', n; end if;
  if exists (select 1 from documentos where titulo = 'DoBeto') then raise exception 'FALHOU: ana viu doc do beto'; end if;
  if (select count(*) from assinaturas) <> 3 then raise exception 'FALHOU: ana deve ver as 3 assinaturas dos seus docs'; end if;
  if exists (select 1 from auditoria where documento_id = '10000000-0000-0000-0000-000000000003') then raise exception 'FALHOU: auditoria de doc alheio'; end if;

  begin update assinaturas set ip = 'x'; raise exception 'FALHOU: staff alterou assinatura';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin delete from auditoria; raise exception 'FALHOU: staff apagou auditoria';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform 1 from otps; raise exception 'FALHOU: staff leu otps';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform corpo from fila_email; raise exception 'FALHOU: staff leu corpo da fila';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform liberar_proximo('10000000-0000-0000-0000-000000000001'); raise exception 'FALHOU: staff chamou funcao interna';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;

  -- documento novo: so rascunho; status nao muda; documento enviado fica congelado
  begin insert into documentos (dono, titulo, arquivo_path, hash_sha256, status) values (auth.uid(), 'x', 'a/9/o.pdf', repeat('d', 64), 'pendente'); raise exception 'FALHOU: insert pendente';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin insert into documentos (dono, titulo, arquivo_path, hash_sha256) values ('00000000-0000-0000-0000-00000000000b', 'x', 'a/9/o.pdf', repeat('d', 64)); raise exception 'FALHOU: criou doc em nome de outro';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  insert into documentos (id, dono, titulo, arquivo_path, hash_sha256) values ('10000000-0000-0000-0000-000000000009', auth.uid(), 'Rascunho', 'a/9/o.pdf', repeat('d', 64));
  begin update documentos set status = 'concluido' where id = '10000000-0000-0000-0000-000000000009'; raise exception 'FALHOU: staff mudou status';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  update documentos set titulo = 'Rascunho 2', hash_sha256 = repeat('e', 64) where id = '10000000-0000-0000-0000-000000000009';
  begin update documentos set hash_sha256 = repeat('f', 64) where id = '10000000-0000-0000-0000-000000000002'; raise exception 'FALHOU: hash de doc enviado mutavel';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  -- staff nao forca estado nem token do signatario (achado 4)
  insert into signatarios (id, documento_id, nome, email, estado, token_hash)
    values ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000009', 'X', 'x@x.com', 'assinado', 'tokenforjado');
  update signatarios set estado = 'liberado', token_hash = 'outro' where id = '20000000-0000-0000-0000-000000000009';
  if (select estado || coalesce(token_hash, '-') from signatarios where id = '20000000-0000-0000-0000-000000000009') <> 'aguardando-' then
    raise exception 'FALHOU: staff forcou estado/token do signatario';
  end if;
  -- staff nao escolhe codigo_verificacao (achado 13)
  insert into documentos (id, dono, titulo, arquivo_path, hash_sha256, codigo_verificacao)
    values ('10000000-0000-0000-0000-00000000000a', auth.uid(), 'Cod', 'a/a/o.pdf', repeat('d', 64), 'FORJADO');
  if (select codigo_verificacao from documentos where id = '10000000-0000-0000-0000-00000000000a') = 'FORJADO' then raise exception 'FALHOU: codigo_verificacao escolhido pelo staff'; end if;
  begin update documentos set codigo_verificacao = 'FORJADO' where id = '10000000-0000-0000-0000-00000000000a'; raise exception 'FALHOU: codigo mutavel';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  delete from documentos where id = '10000000-0000-0000-0000-00000000000a';
  begin update documentos set titulo = 'trocado' where id = '10000000-0000-0000-0000-000000000002'; raise exception 'FALHOU: titulo de doc enviado mutavel';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  delete from documentos where id = '10000000-0000-0000-0000-000000000009';
  delete from documentos where id = '10000000-0000-0000-0000-000000000002'; -- enviado: RLS filtra, 0 linhas
  if not exists (select 1 from documentos where id = '10000000-0000-0000-0000-000000000002') then raise exception 'FALHOU: staff apagou doc enviado'; end if;

  -- ip_coincide_dono: S1 (1.1.1.1 = enviado pela ana) coincide; S2 (ip nulo) e S5 (7.7.7.7) nao
  if (select array_agg(signatario_id) from ip_coincide_dono('10000000-0000-0000-0000-000000000001')) <> array['20000000-0000-0000-0000-000000000001']::uuid[] then
    raise exception 'FALHOU: ip_coincide_dono deveria devolver so S1';
  end if;
  begin perform ip_coincide_dono('10000000-0000-0000-0000-000000000003'); raise exception 'FALHOU: ana consultou doc do beto';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;

  -- chave do agente
  if length(gerar_chave_agente()) < 40 then raise exception 'FALHOU: chave do agente'; end if;
end $$;
reset role;

-- ===== RLS: 'carlos' (sem staff) nao ve nada, nao gera chave =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
set role authenticated;
do $$
begin
  if (select count(*) from documentos) <> 0 or (select count(*) from auditoria) <> 0 then raise exception 'FALHOU: nao-staff viu dados'; end if;
  begin perform gerar_chave_agente(); raise exception 'FALHOU: nao-staff gerou chave';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
end $$;
reset role;

do $$ begin raise notice 'TESTES SQL OK'; end $$;
