# Extensão Termos - Agente Outlook
- Instalar (Chrome/Edge): `chrome://extensions` (ou `edge://extensions`) > Modo do desenvolvedor > Carregar sem compactação > pasta `extensao/`.
- Clicar no ícone da extensão, colar a chave `tt_...` (app > Agente de e-mail) e Salvar.
- Aba do Outlook aberta: o agente liga sozinho (selo verde) e envia a fila em até 5 s.
- Sem aba aberta: a cada 1 min a extensão olha a fila; se houver e-mails, abre o Outlook em segundo plano, envia e fecha a aba. Precisa do navegador aberto e de você logado no Outlook.
- Atualizar o código: editar os arquivos e clicar em "Recarregar" na extensão.
