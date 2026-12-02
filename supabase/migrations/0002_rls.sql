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
