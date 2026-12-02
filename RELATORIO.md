# Relatório (2/12/2026)

## Pronto e testado
- Regras puras (OTP 60 s/10 por 24 h/5 tentativas/10 min, ordem, hash, CPF): `node --test tests/regras.test.ts` (9/9).
- SQL em Postgres em memória (pglite + stub Supabase): imutabilidade, RLS, fluxo sequencial/paralelo, recusa com OTP: `cd tests/sql && npm i && node rodar.mjs`.
- Front com `?mock=1` no preview: todas as rotas, criar → posicionar → enviar → OTP → assinar, recusa com OTP, lote CSV, mobile 375 px.

- Isolamento: schema `termos`; migrations idempotentes (aplicadas 2x no teste); teste confere que nada foi criado em `public`. Colisões com o controle conferidas só por leitura do SQL dele (sem auth.users trigger, sem Storage).

## NÃO verificado
- Edge Functions e `_shared/*.ts`: nunca rodaram nem passaram por `deno check` (sem Deno/Supabase CLI). Incluem pdf-lib (carimbo, certificado), Storage, URL assinada, `auth.getUser`.
- Nada contra Supabase real (nem a exposição do schema `termos` na API, nem coexistência com os dados do controle): login e-mail+senha, grants/policies em `storage.objects`, gatilho em `auth.users`, RLS real.
- Agente Outlook (`agente/enviar_outlook.py`): só sintaxe; nenhum e-mail enviado.
- Front: sem testes automáticos; `.select("id")`/`.select("versao")` não testados no PostgREST; só CSV (sem .xlsx); posicionador não abre em `file://` (pdf.js é módulo ES); faixa do mock no mobile só conferida por CSS.
- Revisões `web-design-guidelines` e `design-taste-frontend` rodadas (só leitura de código); principais correções aplicadas. Ficam para depois: virtualização de listas, aviso de alterações não salvas, `Intl` em datas, aspas tipográficas, nbsp.
- Sem verificar no front: Copiar com clipboard real, volta pós-login com OAuth real, leitor de tela (live regions, foco do `<dialog>`), contraste, visual final de hover/quebra/safe-area.

## Riscos e limites conhecidos
- **Dono assina pelo signatário:** mitigado por alerta; não impedido. A Edge grava o IP do staff na auditoria (`enviado`, `lembrete`, `cancelado`) e a RPC `ip_coincide_dono(documento)` lista signatários cujo IP de assinatura coincide com o do dono. IP igual em rede interna gera falso positivo.
- OTP e convites dependem do agente do dono ligado.
- `TOKEN_SECRET` (HMAC) vazado = links deriváveis. Secrets: `TOKEN_SECRET`, `SITE_URL`.
- IP da evidência: `cf-connecting-ip` ou último salto do `x-forwarded-for`; não confirmado no gateway do Supabase.
- Corrida de 60 s entre dois pedidos de OTP simultâneos pode gerar 1 código a mais (`shortcut:`).
- Carimbo ignora `/Rotate` da página.

- `termos_usuarios` (listar/criar/redefinir_senha/alterar) nunca rodou: sem Deno nem Supabase real. Só as regras puras (`senhaTemporaria`, `validarAlteracao`) têm teste. Redefinir senha de login existente muda também a senha do controle.

## Pendências do usuário
- Projeto Supabase compartilhado com controle-saida-mi: colar `supabase/instalar_no_editor.sql` no SQL Editor, adicionar `termos` em Exposed schemas, `functions deploy`, definir secrets, marcar `termos.perfis_termos.staff`; preencher `js/config.js`.
- Encerrar `python -m http.server` (porta 8791); apagar `termos-treinamento-spa/.claude/`; limpar scratchpad.
- Nenhum commit feito.
