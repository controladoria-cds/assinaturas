const $ = (id) => document.getElementById(id), st = (t) => { $('st').textContent = t; };
const atual = chrome.runtime.getManifest().version;
chrome.storage.local.get('chave').then(({ chave }) => { st(chave ? 'Chave salva (termina em …' + chave.slice(-4) + ').' : 'Nenhuma chave salva. Gere uma no app ou cole abaixo.'); if (!chave) $('man').open = true; });

// Atualizacao: 1a vez (ou permissao perdida) pede a pasta da extensao; depois disso o proprio agente atualiza sozinho.
async function pasta(escolher) {
  let dir = await PastaDB.pegar();
  if (dir && (await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    if ((await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') dir = null;
  }
  if (!dir && escolher) {
    dir = await showDirectoryPicker({ id: 'termos-ext', mode: 'readwrite' });
    if (!(await pastaValida(dir))) { st('Essa nao e a pasta da extensao (nao achei o manifest.json dela). Escolha a pasta onde descompactou.'); return null; }
    await PastaDB.guardar(dir);
  }
  return dir;
}
async function pintar() {
  const { nova, erroUpd } = await chrome.storage.local.get(['nova', 'erroUpd']);
  if (erroUpd) st('Última tentativa de atualizar falhou: ' + erroUpd);
  const dir = await PastaDB.pegar().catch(() => null);
  const ok = dir && (await dir.queryPermission({ mode: 'readwrite' })) === 'granted';
  $('ver').textContent = 'Versão ' + atual + (nova ? ' · nova versão ' + nova + ' disponível' : ' · atualizada');
  $('upd').hidden = !nova && ok;
  $('upd-txt').textContent = nova ? 'Há uma versão nova. Atualizar leva alguns segundos.' : 'Para atualizar sozinha no futuro, autorize a pasta da extensão uma vez.';
  $('upd-b').textContent = nova ? 'Atualizar agora' : 'Autorizar atualização automática';
}
$('upd-b').onclick = async () => {
  // o seletor de pasta fecha o popup do icone: faz o passo numa aba da propria extensao
  if (!location.search) { chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?aba=1') }); window.close(); return; }
  try {
    const dir = await pasta(true); if (!dir) return;
    const { nova } = await chrome.storage.local.get('nova');
    if (!nova) { st('Pasta autorizada. As próximas versões entram sozinhas.'); return pintar(); }
    st('Atualizando…'); await aplicar(await versaoPublicada(), dir); chrome.runtime.reload();
  } catch (e) { st(e.name === 'AbortError' ? 'Cancelado.' : 'Não deu certo: ' + e.message); }
};
pintar(); chrome.runtime.sendMessage({ tipo: 'checarVersao' }).then(pintar).catch(() => {});

$('b').onclick = async () => {
  const m = $('k').value.match(/tt_[0-9a-f]{64}/i);   // aceita o texto colado inteiro
  if (!m) { st('Nao achei uma chave tt_ valida no texto colado.'); return; }
  st('Testando…');
  const r = await chrome.runtime.sendMessage({ tipo: 'salvarChave', chave: m[0] });
  if (!r.ok) { st(r.erro === 'recusada' ? 'Chave NAO aceita pelo servidor. Gere outra no app.' : r.erro === 'sem_conexao' ? 'Sem conexao com o servidor.' : 'Chave invalida.'); return; }
  $('k').value = ''; st('Chave aceita e salva (termina em …' + m[0].slice(-4) + '). O agente liga sozinho nas abas do Outlook.');
};
