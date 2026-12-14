-- Perfil Portaria: so Termos Portaria e agente de e-mail. Sem staff; ve e cria apenas os PROPRIOS documentos. Idempotente.
set search_path = termos;

alter table termos.perfis_termos add column if not exists portaria boolean not null default false;
update termos.perfis_termos set portaria = false where staff or consulta;

create or replace function termos.eh_portaria() returns boolean language sql stable security definer set search_path = termos as
$$ select coalesce((select portaria and not staff and not consulta from termos.perfis_termos where id = auth.uid()), false) $$;
revoke execute on function termos.eh_portaria() from public, anon;
grant execute on function termos.eh_portaria() to authenticated, service_role;

drop policy if exists docs_portaria_ler on termos.documentos;
create policy docs_portaria_ler on termos.documentos for select to authenticated using (termos.eh_portaria() and dono = auth.uid());
drop policy if exists docs_portaria_inserir on termos.documentos;
create policy docs_portaria_inserir on termos.documentos for insert to authenticated
  with check (termos.eh_portaria() and dono = auth.uid() and status = 'rascunho' and arquivo_path = auth.uid()::text || '/' || id::text || '.pdf');
drop policy if exists docs_portaria_apagar on termos.documentos;
create policy docs_portaria_apagar on termos.documentos for delete to authenticated
  using (termos.eh_portaria() and dono = auth.uid() and status = 'rascunho');

drop policy if exists sig_portaria_inserir on termos.signatarios;
create policy sig_portaria_inserir on termos.signatarios for insert to authenticated
  with check (termos.eh_portaria() and exists (select 1 from termos.documentos d where d.id = documento_id and d.status = 'rascunho' and d.dono = auth.uid()));

drop policy if exists termos_portaria_ler on storage.objects;
create policy termos_portaria_ler on storage.objects for select to authenticated
  using (bucket_id = 'termos' and termos.eh_portaria() and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists termos_portaria_criar on storage.objects;
create policy termos_portaria_criar on storage.objects for insert to authenticated
  with check (bucket_id = 'termos' and termos.eh_portaria() and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from termos.documentos d where d.status <> 'rascunho' and d.arquivo_path = objects.name));
drop policy if exists termos_portaria_apagar on storage.objects;
create policy termos_portaria_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'termos' and termos.eh_portaria() and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from termos.documentos d where d.status <> 'rascunho' and d.arquivo_path = objects.name));

-- Chave do agente de e-mail: staff ou portaria.
create or replace function termos.gerar_chave_agente() returns text language plpgsql security definer set search_path = termos as $$
declare v_chave text := 'tt_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not (termos.eh_staff() or termos.eh_portaria()) then raise exception 'sem_permissao'; end if;
  insert into termos.agentes (dono, chave_hash) values (auth.uid(), encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'))
  on conflict (dono) do update set chave_hash = excluded.chave_hash;
  return v_chave;
end $$;
reset search_path;
