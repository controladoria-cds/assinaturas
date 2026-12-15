-- Perfil Portaria (roda em banco limpo: node rodar.mjs portaria.test.sql).
set search_path = termos;
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000a', '{"user_name":"ana"}');
update perfis_termos set staff = true where github_login = 'ana';
insert into documentos (id, dono, titulo, arquivo_path, hash_sha256, ordem) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'S', 'a/1.pdf', repeat('a', 64), 'paralela');
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000d', '{"user_name":"porta"}');
update perfis_termos set portaria = true where id = '00000000-0000-0000-0000-00000000000d';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false), set_config('request.jwt.claim.role', 'authenticated', false);
set role authenticated;
do $$ begin
  if (select count(*) from documentos) <> 0 then raise exception 'FALHOU: portaria ve documento de outro'; end if;
  insert into documentos (id, dono, titulo, arquivo_path, hash_sha256, ordem) values
    ('10000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'P', '00000000-0000-0000-0000-00000000000d/10000000-0000-0000-0000-00000000000d.pdf', repeat('d', 64), 'paralela');
  insert into signatarios (documento_id, ordem, nome, email) values ('10000000-0000-0000-0000-00000000000d', 1, 'x', 'x@x.com');
  insert into storage.objects (bucket_id, name) values ('termos', '00000000-0000-0000-0000-00000000000d/10000000-0000-0000-0000-00000000000d.pdf');
  if (select count(*) from documentos) <> 1 then raise exception 'FALHOU: portaria nao ve o proprio'; end if;
  if (select count(*) from storage.objects) <> 1 then raise exception 'FALHOU: portaria nao ve so o proprio arquivo'; end if;
  if gerar_chave_agente() is null then raise exception 'FALHOU: portaria sem chave do agente'; end if;
  begin
    insert into modelos_termo (nome, versao, corpo, hash) values ('m', 1, 'c', 'h');
    raise exception 'FALHOU: portaria criou modelo';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into documentos (dono, titulo, arquivo_path, hash_sha256, ordem) values ('00000000-0000-0000-0000-00000000000a', 'z', 'z', repeat('e', 64), 'paralela');
    raise exception 'FALHOU: portaria criou em nome de outro';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Depois de enviado, o PDF original fica travado.
reset role;
select set_config('request.jwt.claim.role', 'service_role', false);
update documentos set status = 'pendente' where id = '10000000-0000-0000-0000-00000000000d';
select set_config('request.jwt.claim.role', 'authenticated', false);
set role authenticated;
do $$ declare n int; begin
  delete from storage.objects where bucket_id = 'termos';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: portaria apagou PDF enviado'; end if;
end $$;
reset role;
-- Historico: portaria ve documentos de OUTRO usuario portaria (e o PDF), mas nao os de staff.
insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000e', '{"user_name":"porta2"}');
update perfis_termos set portaria = true where id = '00000000-0000-0000-0000-00000000000e';
insert into documentos (id, dono, titulo, arquivo_path, hash_sha256, ordem) values ('10000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000e', 'Q', 'e/1.pdf', repeat('f', 64), 'paralela');
insert into storage.objects (bucket_id, name) values ('termos', 'e/1.pdf');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false), set_config('request.jwt.claim.role', 'authenticated', false);
set role authenticated;
do $$ begin
  if (select count(*) from documentos) <> 2 then raise exception 'FALHOU: portaria nao ve documento de outra portaria (ou ve o de staff)'; end if;
  if (select count(*) from storage.objects where name = 'e/1.pdf') <> 1 then raise exception 'FALHOU: portaria nao le PDF de outra portaria'; end if;
  if (select count(*) from documentos where dono = '00000000-0000-0000-0000-00000000000a') <> 0 then raise exception 'FALHOU: portaria ve documento de staff'; end if;
end $$;
reset role;
