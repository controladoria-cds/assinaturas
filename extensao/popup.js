const $ = (id) => document.getElementById(id), st = (t) => { $('st').textContent = t; };
chrome.storage.local.get('chave').then(({ chave }) => st(chave ? 'Chave salva (termina em ...' + chave.slice(-4) + '). Cole outra para trocar.' : 'Nenhuma chave salva.'));
$('b').onclick = async () => {
  const m = $('k').value.match(/tt_[0-9a-f]{64}/i);   // aceita o texto colado inteiro
  if (!m) { st('Nao achei uma chave tt_ valida no texto colado.'); return; }
  st('Testando...');
  const r = await chrome.runtime.sendMessage({ tipo: 'fila', corpo: { acao: 'ok', id: '00000000-0000-0000-0000-000000000000' }, chave: m[0] });
  if (r.status === 401) { st('Chave NAO aceita pelo servidor. Gere outra no app.'); return; }
  if (!r.status) { st('Sem conexao com o servidor: ' + r.erro); return; }
  await chrome.storage.local.set({ chave: m[0] });   // 404 item_nao_encontrado = chave aceita
  $('k').value = ''; st('Chave aceita e salva (termina em ...' + m[0].slice(-4) + '). O agente liga sozinho nas abas do Outlook.');
};
