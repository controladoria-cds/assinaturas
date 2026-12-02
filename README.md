# Termos de Treinamento (SPA)

Front estático (HTML + JS clássico, sem build, sem CDN) + Supabase (Postgres, Auth e-mail+senha, Storage, Edge Functions). Contrato: `SPEC.md`.

## Rodar local
- `python -m http.server 8791` na raiz e abrir `http://localhost:8791/`.
- Demonstração sem Supabase: `http://localhost:8791/?mock=1` (dados falsos; código de assinatura `123456`; link de teste `#/assinar/demo`).
- Posicionar assinatura (pdf.js, módulo ES) precisa de HTTP; em `file://` o resto abre, o posicionador não.

## Configurar
- `js/config.js`: `SUPABASE_URL` e `SUPABASE_ANON_KEY` (a anon key é pública). Valores reais podem ir em `js/config.local.js` (ignorado pelo Git).
- Login: e-mail+senha do Supabase Auth (igual ao controle-saida-mi; sem GitHub; cadastros desligados). Primeiro admin: logins ja existem em `auth.users`; marque por SQL e depois use a aba de usuarios (function `termos_usuarios`).
- Liberar um usuário (1º login cria o perfil com `staff=false`): `update termos.perfis_termos set staff = true, admin = true where id = (select id from auth.users where email = '<e-mail>');` (usuários do controle-saida-mi coexistem em `auth.users`; só quem for marcado staff acessa o app).

## Backend
- Projeto COMPARTILHADO com controle-saida-mi: tudo vive no schema `termos` (nada novo em `public`; único objeto fora é o gatilho `termos_novo_usuario` em `auth.users`). O controle aplicou SQL pelo editor, sem histórico: padrão = colar `supabase/instalar_no_editor.sql` no SQL Editor (idempotente); `supabase db push` só se aceitar.
- Depois: Dashboard > Settings > API > Exposed schemas: adicionar `termos`.
- `supabase functions deploy assinar enviar verificar fila termos_usuarios` (o usuario faz o deploy).
- Segredos das funções (`supabase secrets set`): `TOKEN_SECRET`, `SITE_URL` (URL do Pages). Ver `supabase/` e `RELATORIO.md`.
- `assinar`, `verificar` e `fila` com `verify_jwt = false` (token do link / chave do agente); `enviar` exige JWT (ver `supabase/config.toml`).

## Agente de e-mail
- `powershell -ExecutionPolicy Bypass -File agente\enviar_outlook.ps1 -Url https://SEU-PROJETO.supabase.co/functions/v1/fila -Chave tt_xxx` (PowerShell 5.1 do Windows, nada a instalar; precisa do Outlook CLASSICO aberto; `-Intervalo`, `-Rascunho`, `-UmaVez`). Alternativa com Python: `agente/enviar_outlook.py`.

## Deploy (GitHub Pages)
- Repo público na org `controladoria-cds`; Settings > Pages > Deploy from branch `main` / raiz. Hash router: não precisa de regra de rewrite.

## Mapa
- `index.html` casca (menu, barra, ícones SVG) · `css/app.css` (B4 portado) + `css/spa.css` · `js/app.js` router/guarda · `js/api.js` Supabase · `js/mock.js` demo · `js/views-*.js` telas · `js/posicionar.js` (adaptado: `TT.posicionar()`) · `vendor/` supabase-js, pdf-lib, pdfjs.
- Posições de assinatura: o posicionador guarda fração da página; o front converte para pontos PDF (origem embaixo-esquerda, caixa 166x41) ao gravar em `signatarios.pagina/x/y`.
