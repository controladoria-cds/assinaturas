-- 3 perfis: Admin (admin+staff), Suprimentos (staff), Consulta (consulta, sem staff). Idempotente.
-- Consulta: ve TODOS os documentos/arquivos; nunca escreve. Staff/Suprimentos passa a ver TODOS; escreve so nos proprios (admin em todos).
set search_path = termos;

alter table termos.perfis_termos add column if not exists consulta boolean not null default false;
-- consulta e staff sao exclusivos (admin implica staff)
update termos.perfis_termos set consulta = false where staff;

create or replace function termos.eh_consulta() returns boolean language sql stable security definer set search_path = termos as
$$ select coalesce((select consulta and not staff from termos.perfis_termos where id = auth.uid()), false) $$;
grant execute on function termos.eh_consulta() to authenticated;

-- LEITURA: staff e consulta veem tudo
drop policy if exists docs_ler on termos.documentos;
create policy docs_ler on termos.documentos for select to authenticated using (termos.eh_staff() or termos.eh_consulta());

-- ESCRITA em signatarios: antes dependia da RLS de documentos (so dono/admin); agora docs_ler abre para todos, entao exige dono/admin aqui
drop policy if exists sig_escrever on termos.signatarios;
create policy sig_escrever on termos.signatarios for all to authenticated
  using (termos.eh_staff() and exists (select 1 from termos.documentos d where d.id = documento_id and d.status = 'rascunho' and (d.dono = auth.uid() or termos.eh_admin())))
  with check (termos.eh_staff() and exists (select 1 from termos.documentos d where d.id = documento_id and d.status = 'rascunho' and (d.dono = auth.uid() or termos.eh_admin())));

-- sig_ler, ass_ler, aud_ler herdam docs_ler (subconsulta passa pela RLS de documentos): recriadas so para ficar explicito
drop policy if exists sig_ler on termos.signatarios;
create policy sig_ler on termos.signatarios for select to authenticated using (exists (select 1 from termos.documentos d where d.id = documento_id));
drop policy if exists aud_ler on termos.auditoria;
create policy aud_ler on termos.auditoria for select to authenticated
  using ((documento_id is not null and exists (select 1 from termos.documentos d where d.id = documento_id)) or termos.eh_admin());

-- STORAGE: ler PDFs de todos; criar/apagar continuam so staff na propria pasta e so em rascunho (trava da 0005 mantida)
drop policy if exists termos_ler on storage.objects;
create policy termos_ler on storage.objects for select to authenticated
  using (bucket_id = 'termos' and (termos.eh_staff() or termos.eh_consulta()));
