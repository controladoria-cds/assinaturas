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
