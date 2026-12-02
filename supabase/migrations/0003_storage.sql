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
