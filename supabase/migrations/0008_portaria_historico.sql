-- Portaria passa a ver (so leitura) os documentos de TODOS os usuarios Portaria, nao so os proprios. Documentos de staff/consulta continuam fora. Idempotente.
set search_path = termos;

create or replace function termos.dono_portaria(p_id uuid) returns boolean language sql stable security definer set search_path = termos as
$$ select coalesce((select portaria and not staff and not consulta from termos.perfis_termos where id = p_id), false) $$;
revoke execute on function termos.dono_portaria(uuid) from public, anon;
grant execute on function termos.dono_portaria(uuid) to authenticated, service_role;

drop policy if exists docs_portaria_ler on termos.documentos;
create policy docs_portaria_ler on termos.documentos for select to authenticated using (termos.eh_portaria() and termos.dono_portaria(dono));

-- PDFs: a propria pasta (como antes) + original e assinado dos documentos que a portaria enxerga
drop policy if exists termos_portaria_ler on storage.objects;
create policy termos_portaria_ler on storage.objects for select to authenticated
  using (bucket_id = 'termos' and termos.eh_portaria() and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from termos.documentos d where d.arquivo_path = objects.name or d.pdf_final_path = objects.name)));
reset search_path;
