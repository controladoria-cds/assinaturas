-- Arquivos congelados depois do envio + tentativas da fila de e-mail.
set search_path = termos;

-- Staff so cria/apaga arquivos de documento em rascunho (pendente, concluido etc. ficam travados).
drop policy if exists termos_criar on storage.objects;
create policy termos_criar on storage.objects for insert to authenticated
  with check (bucket_id = 'termos' and termos.eh_staff() and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from termos.documentos d where d.status <> 'rascunho' and d.id::text = (storage.foldername(name))[2]));
drop policy if exists termos_apagar on storage.objects;
create policy termos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'termos' and termos.eh_staff() and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from termos.documentos d where d.status <> 'rascunho' and d.id::text = (storage.foldername(name))[2]));

-- Retentativa: a fila tenta ate 3 vezes antes de marcar erro.
alter table termos.fila_email add column if not exists tentativas int not null default 0;
