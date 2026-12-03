// Ponte entre o app (GitHub Pages) e a extensao: informa versao/estado e recebe a chave sem copiar e colar.
(() => {
  const v = chrome.runtime.getManifest().version;
  const avisar = async () => {
    const { nova, chave } = await chrome.storage.local.get(['nova', 'chave']);
    document.documentElement.dataset.ttExt = v;
    document.documentElement.dataset.ttExtNova = nova || '';
    document.documentElement.dataset.ttExtChave = chave ? '1' : '';
    document.dispatchEvent(new CustomEvent('tt-ext'));
  };
  avisar();
  chrome.storage.onChanged.addListener(avisar);
  window.addEventListener('message', async (e) => {
    if (e.source !== window || e.origin !== location.origin || !e.data) return;
    if (e.data.tipo === 'tt-ping') return avisar();
    if (e.data.tipo !== 'tt-chave') return;
    // outra pagina da mesma origem (github.io) poderia trocar a chave: o dialogo nativo exige um clique real
    if (!confirm('Ativar no agente de e-mail a chave terminada em ' + String(e.data.chave).slice(-4) + '?')) return window.postMessage({ tipo: 'tt-chave-ok', ok: false, erro: 'cancelado' }, location.origin);
    const r = await chrome.runtime.sendMessage({ tipo: 'salvarChave', chave: e.data.chave }).catch(() => ({ ok: false, erro: 'extensao' }));
    window.postMessage({ tipo: 'tt-chave-ok', ok: !!(r && r.ok), erro: r && r.erro }, location.origin);
    avisar();
  });
})();
