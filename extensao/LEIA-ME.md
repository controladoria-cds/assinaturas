# Extensão Assinaturas (agente de e-mail)

- Envia a fila de e-mails do app pelo Outlook web (Edge/Chrome). Sem PowerShell, sem favorito.
- **Instalar:** tela "Agente de e-mail" do app → Instalar extensão (escolher pasta) → `edge://extensions` ou `chrome://extensions` → Modo do desenvolvedor → Carregar sem pacote (Chrome: "sem compactação").
- **Chave:** "Gerar chave e ativar" no app; chega sozinha à extensão (ou cole no ícone).
- **Atualizar (dev):** mude `version` no `manifest.json`, rode `python extensao/empacotar.py`, commit e push. Gera `termos-extensao.zip` e `versao.json`.
- **Atualização nos usuários:** a cada hora a extensão compara com `versao.json`. Com a pasta autorizada (ícone → "Autorizar atualização automática", uma vez), baixa os arquivos, grava e recarrega sozinha. Sem autorização, o ícone mostra ↑ e "Atualizar agora" faz o mesmo com 1 clique.
- **Limite:** o navegador não deixa extensão fora da loja se atualizar sem a permissão da pasta. Quem tem acesso de escrita ao repositório controla o código de todos; só publique pelo fluxo acima.
- Arquivos: `background.js` (fila, alarmes, versão), `content.js` (Outlook), `app.js` (ponte com o app), `atualizar.js` (atualizador), `popup.*`.
