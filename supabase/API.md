# API (front <-> Supabase)

**Schema:** projeto compartilhado; nossas tabelas/RPCs estao no schema `termos` (adicionar em Settings > API > Exposed schemas). No front: `createClient(url, anonKey, {db:{schema:'termos'}})`; `from('documentos')`, `from('perfis_termos')` (antes `perfis`) e `rpc(...)` passam a apontar para `termos`. Auth e Storage nao mudam. Staff = `termos.perfis_termos.staff` (manual).

Base: `SUPABASE_URL/functions/v1/<fn>`, `POST` JSON, `Content-Type: application/json`. Publicas: sem header de auth. Staff (`enviar`): `Authorization: Bearer <access_token>` + `apikey: <anon>`.
Erro: HTTP 4xx/5xx com `{erro, mensagem, ...extra}`. Sucesso: `{ok:true, ...}`.

## Secrets da Edge (nunca no Git)
`TOKEN_SECRET` (obrigatorio, string longa aleatoria), `SITE_URL` (obrigatorio, ex. `https://controladoria-cds.github.io/termos-treinamento-spa`). E-mail: sempre `fila_email`, enviado pelo agente Outlook local do dono do documento.

## Staff: leitura/escrita direta (supabase-js + RLS)
- Storage `termos` (privado): `<uid>/<documento_id>/original.pdf` (so PDF, 20 MB). `final.pdf` e escrito pelo servidor.
- Criar documento: `documentos.insert({dono: uid, titulo, arquivo_path, hash_sha256 (hex 64, do PDF), tamanho, ordem, prazo, tags, enviar_para})` (sempre `rascunho`; `id` gerado antes se quiser usar no path).
- `signatarios.insert/update/delete` so em rascunho: `{documento_id, ordem, nome, cpf, email, pagina, x, y, w, h}`; x,y em pontos PDF a partir do canto SUPERIOR esquerdo; w=166, h=41 padrao.
- Ler: `documentos`, `signatarios`, `assinaturas`, `auditoria` (so do proprio dono; admin ve tudo), `modelos_termo` (insert = versao nova; `versao`/`hash` automaticos; so `ativo` muda), `lotes`, `fila_email` (sem `corpo`).
- Alerta de fraude: `supabase.rpc('ip_coincide_dono', {p_documento})` -> `[{signatario_id}]` dos signatarios cujo IP de assinatura e igual ao IP de uma acao do dono (`enviar`/`lembrar`/`cancelar`) no documento. So o dono. Detecta, nao impede; rede interna compartilhada gera falso positivo.
- Chave do agente: `supabase.rpc('gerar_chave_agente')` -> texto `tt_...` mostrado UMA vez.
- Status nunca muda pelo cliente; so pelas functions.

## `enviar` (staff) `{acao, documento_id}`
- `enviar` (padrao): valida (>=1 signatario, e-mail/CPF, prazo, hash do arquivo), gera tokens, status `pendente`, convida (sequencial: so o 1o). Resposta `{links:[{signatario_id,nome,email,link}]}` (todos; tokens sao derivaveis, nao guardados).
- `lembrar` -> `{enviados}` (1 por signatario/hora). `cancelar {motivo}` (rascunho/pendente). `refinalizar` (concluido sem PDF final).
- Erros: `status_invalido 409`, `sem_signatarios|email_invalido|cpf_invalido|prazo_vencido|hash_diferente|arquivo_ausente|arquivo_invalido 422` (arquivo fora da pasta do dono), `ja_finalizado 409` (refinalizar), `sem_permissao 403`, `documento_nao_encontrado 404`.

## `termos_usuarios` (admin: `perfis_termos.admin` e `staff`) `{acao, ...}`
Login e e-mail+senha em `auth.users` (compartilhado com o controle-saida-mi; sem signUp, cadastros desligados). Auth `Bearer` do admin.
- `listar` -> `{usuarios:[{id,email,nome,staff,admin,consulta,ultimo_acesso,eu}]}` (todos os logins do projeto; quem so usa o controle aparece com `staff:false`).
- `criar {email, nome, staff, admin, consulta}` -> `{id, existente, senha_temporaria}`. E-mail novo: cria login com senha temporaria (mostrada UMA vez) e `user_metadata.trocar_senha=true` (o front deve forcar a troca, como o controle). E-mail ja existente: so cria/atualiza o perfil; `existente:true`, `senha_temporaria:null`, senha intocada. `admin` implica `staff`.
- `redefinir_senha {id}` -> `{senha_temporaria}` (nova, uma vez, `trocar_senha=true`). Atencao: a senha e a mesma do controle-saida-mi.
- `alterar {id, staff, admin, consulta, nome?, senha?}` -> `{ok}`. Erros `400 proprio_admin` (nao tira o proprio admin) e `400 ultimo_admin`; `404 usuario_nao_encontrado`.
- `excluir {id}` -> `{ok, modo:'apagado'|'acesso_removido', motivo:null|'usa_controle'|'tem_historico'}`. So apaga o login (`auth.users`) se ele NAO esta em `public.perfis` (controle) e nao tem documentos, lotes, fila de e-mail nem auditoria como ator; senao so zera `staff/admin` no Termos. Erros `400 proprio_admin|ultimo_admin`, `404 usuario_nao_encontrado`.
- Auditoria (`auditoria`, sem senha): `usuario_criado`, `usuario_alterado`, `usuario_excluido` (com `modo`). Outros erros: `401 nao_autenticado`, `403 sem_permissao`, `400 email_invalido|nome_invalido|id_obrigatorio|auth`.

## `assinar` (publica) `{acao, token, ...}`; `token` = fim do link `#/assinar/<token>`
- `abrir` -> `{pode_assinar, motivo, documento:{id,titulo,status,prazo,codigo_verificacao,hash_sha256}, signatario:{nome,email_mascarado,cpf_mascarado,estado}, caixa:{pagina,x,y,w,h}, pdf_url, pdf_final_url}`. `pdf_url` vale 5 min (null se nao for a vez). `motivo`: `aguardando_vez|ja_assinou|ja_recusou|documento_<status>`.
- (sem `pedir_otp`: o codigo por e-mail foi removido; a confirmacao e o `email` digitado pelo signatario, que precisa bater com o do convite.)
- `confirmar_assinatura {email}` -> `{concluido, pdf_final_gerado, codigo_verificacao}`. Erro `422 email_errado`; `409 documento_alterado` (hash nao confere); `409 estado_invalido`.
- `recusar {motivo, email}` (ambos obrigatorios; `email` confere com o do convite, como em `confirmar_assinatura`) -> `{ok}`; encerra o documento.
- Qualquer acao: `404 link_invalido`; `409 <motivo>` se nao puder assinar.

## `verificar` (publica)
- `{acao:'verificar', codigo}` -> `{documento:{titulo,status,hash_sha256,criado_em}, signatarios:[{nome,estado,assinado_em}]}`; `404 nao_encontrado`.
- `{acao:'validar_hash', sha256}` -> `{encontrado, tipo:'original'|'final', documento:{titulo,status,codigo_verificacao}}`.

## `fila` (agente local) `{chave, acao}`
Agente: `powershell -ExecutionPolicy Bypass -File agente\enviar_outlook.ps1 -Url https://SEU-PROJETO.supabase.co/functions/v1/fila -Chave tt_xxx` (PowerShell 5.1 do Windows, nada a instalar; precisa do Outlook CLASSICO aberto; `-Intervalo`, `-Rascunho`, `-UmaVez`). Alternativa com Python: `agente/enviar_outlook.py`.
`listar` (ate 3 itens por chamada) -> `{itens:[{id,para,assunto,corpo,anexo:{nome,b64}|null}]}`; `ok {id}`; `erro {id, erro}`. `401 chave_invalida`.

## Riscos
- OTP e convites dependem do agente do dono estar ligado.
- O dono do documento (via agente) enxerga o corpo dos e-mails, inclusive o OTP: mitigado por alerta (`ip_coincide_dono`), nao impedido.

## Perfis (migracao 0006)
- Admin = `admin+staff`; Suprimentos = `staff` (cria/envia, gerencia modelos, VE TODOS os documentos, escreve so nos proprios); Consulta = `consulta` sem `staff` (so le tudo); Sem acesso = nada. `consulta` e `staff` sao exclusivos (`flags()` zera `consulta` se `staff`).
- Consulta: `enviar` e `fila` respondem 403/401 (exigem `staff`); `termos_usuarios` exige admin. Escrita direta barrada por RLS (`eh_staff()`).
- `redefinir_senha` e `alterar{senha}`: `403 usuario_do_controle` se o id existe em `public.perfis` (login do controle-saida; so leitura).
