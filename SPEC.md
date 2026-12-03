# SPEC — contrato entre banco, Edge Functions e front

Referência funcional: `../termos-treinamento` (Django, NÃO alterar). Tudo em pt-BR.

## Decisões (usuário, 2/12/2026)
- Pasta nova `termos-treinamento-spa/`; sem Git/commit até o usuário pedir. Zero migração de dados.
- Front estático sem build, scripts clássicos (`file://` funciona), sem CDN: tudo em `vendor/`. Hash router (`#/...`), um namespace `window.TT`.
- Supabase projeto compartilhado (schema `termos`). Login: e-mail + senha (Supabase Auth, igual ao controle-saida-mi; sem GitHub; cadastros desligados; usuários criados pela tela `#/usuarios` via Edge Function `termos_usuarios`; senha temporária força troca no 1º acesso via `user_metadata.trocar_senha`). Hospedagem: GitHub Pages, org `controladoria-cds` (repo público, sem segredos; anon key é pública).
- E-mail: grátis. `fila_email` por dono do documento; o agente Outlook local (adaptar `../termos-treinamento/agente/enviar_outlook.py`) envia do Outlook de quem está logado. Risco documentado: OTP do signatário depende do agente ligado.

## Estrutura
```
index.html  css/app.css  js/*.js  vendor/{pdfjs,supabase.js}  img/
supabase/migrations/NNNN_*.sql   supabase/functions/<fn>/index.ts   supabase/functions/_shared/*.ts
tests/ (Deno: regras puras; SQL: imutabilidade)   README.md   RELATORIO.md
```

## Banco (schema public, RLS ligada em tudo)
- Schema `termos` (projeto compartilhado; nada novo em `public`). `perfis_termos(id uuid=auth.users.id, nome, staff bool default false, admin bool default false)`; gatilho cria perfil no 1º login (staff=false; admin liga na mão por SQL). `eh_staff()` security definer.
- `documentos(id, dono uuid, titulo, arquivo_path, hash_sha256, tamanho, ordem 'sequencial'|'paralela', prazo date, tags text[], enviar_para text[], status 'rascunho'|'pendente'|'concluido'|'recusado'|'cancelado'|'expirado', codigo_verificacao unique, pdf_final_path, criado_em, modelo_id null, lote_id null)`.
- `signatarios(id, documento_id, ordem int, nome, cpf null, email, token_hash unique, pagina int, x,y,w=166,h=41 (pontos PDF), estado 'aguardando'|'liberado'|'assinado'|'recusado', convidado_em, lembrete_em)`.
- `otps(id, signatario_id, codigo_hash, criado_em, expira_em (10 min), tentativas smallint, usado bool, ip, user_agent)`. Regras: 60 s entre códigos; máx 10 por 24 h por signatário; 5 tentativas por código.
- `assinaturas` IMUTÁVEL (gatilho `before update or delete` → exception): `signatario_id unique, documento_id, hash_documento, ip, user_agent, assinado_em, codigo_verificacao, dados jsonb`. Recusa também grava aqui? Não: recusa é evento de auditoria + `signatarios.estado`.
- `auditoria` IMUTÁVEL (mesmo gatilho; insert só via função/service role): `id, documento_id null, ator text, evento text, detalhe jsonb, ip, criado_em`.
- `modelos_termo(id, nome, versao int, corpo text, hash, ativo, criado_em)` — versão nova = linha nova, antiga imutável.
- `lotes(id, dono, modelo_id, titulo, criado_em)`; `participantes` = só linhas de `signatarios`/`documentos` ligadas por `lote_id` (um documento por participante, PDF gerado no navegador a partir do modelo + planilha).
- `fila_email(id, dono, para, assunto, corpo, anexo_path null, criado_em, enviado_em null, erro null)`; `agentes(dono pk, chave_hash)` para o agente local.
- RLS: staff vê/edita só `documentos` onde `dono=auth.uid()` (ou todos se `perfis_termos.admin`); `auditoria` e `assinaturas` só `select` p/ staff. Storage bucket `termos` PRIVADO: staff lê/escreve pasta `<uid>/`; signatário só via URL assinada curta emitida pela Edge.
- Funções SQL de apoio (security definer, chamadas só pela Edge/service role): `registrar_auditoria`, `liberar_proximo(documento_id)`, `fechar_documento_se_completo`.

## Edge Functions (Deno; `verify_jwt` false só nas públicas)
Públicas (autenticadas por token do link, nunca JWT): corpo JSON `{acao, token, ...}`.
- `assinar` ações: `abrir` (valida token por hash, prazo, ordem sequencial → devolve doc, signatário, caixa, URL assinada do PDF 5 min), `confirmar_assinatura {email}` (sem codigo por e-mail: o signatario digita o proprio e-mail, que deve bater com o do convite), (5 tentativas/10 min; calcula hash do PDF no servidor e compara com `documentos.hash_sha256`; grava `assinaturas`+auditoria; libera próximo; se completo gera PDF carimbado com pdf-lib + certificado em PDF e envia a `enviar_para`), `recusar {motivo}` (motivo obrigatório; recusa encerra o documento).
- `verificar {codigo}` público: retorna só nome do documento, status, signatários/horários e hash; `validar_hash {sha256}`.
Staff (JWT + `eh_staff`):
- `enviar {documento_id}`: gera tokens (guarda só SHA-256; devolve links UMA vez), enfileira convites (sequencial: só o 1º), status→pendente. `lembrar {documento_id}`, `cancelar {documento_id, motivo}`.
- `fila {chave}` (chave do agente local, hash em `agentes`): lista pendentes do dono / marca enviado.
Regras puras em `_shared/regras.ts` (sem I/O): `podeEmitirOtp`, `validarOtp`, `proximoLiberado`, `sha256hex`, `cpfValido`. Testadas com `deno test`.

## Front (rotas)
`#/` lista com abas Pendentes/Concluídos/Recusados/Cancelados-Expirados (contador) + busca + tags · `#/novo` · `#/documento/:id` (detalhe + eventos) · `#/posicionar/:id` (reuso `static/posicionar.js`) · `#/lote` (modelo + planilha .csv/.xlsx→ CSV simples) · `#/modelos` · `#/auditoria` · `#/validar` · `#/verificar/:codigo` (público) · `#/assinar/:token` (público, sem menu lateral) · `#/entrar` · `#/senha` (trocar senha) · `#/usuarios` (só admin). Config em `js/config.js` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`; arquivo no Git só com placeholders, valores reais em `config.local.js` ignorado ou o próprio config se o usuário preferir — anon é pública).
Visual: portar B4 como está (`static/app.css`, `templates/_icones.html`, `static/img`, `static/menu.js`, DESIGN.md, PRODUCT.md, `.impeccable/brief.md`). Usar skill impeccable; seguir DESIGN.md.

## Perfis (0006)
- Admin (tudo + usuarios); Suprimentos (staff: cria/envia, modelos, ve TODOS os documentos, escreve so nos proprios); Consulta (coluna `perfis_termos.consulta`, sem staff: so ve todos os documentos, detalhe e auditoria). Sem acesso = aguardando liberacao.
- `termos.eh_consulta()`; leitura (docs/storage) para staff ou consulta; escrita so staff dono/admin. Detalhe em supabase/migrations/0006_perfis.sql e API.md.
