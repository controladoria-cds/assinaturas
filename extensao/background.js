importScripts('atualizar.js');
// Faz as chamadas da fila (o CSP do Outlook bloqueia o Supabase na pagina). A chave fica so em chrome.storage.local.
const URL_FILA = 'https://yegeicxbztlgkxlugcim.supabase.co/functions/v1/fila';

const PADROES = ['https://outlook.cloud.microsoft/mail/*', 'https://outlook.office.com/mail/*', 'https://outlook.office365.com/mail/*', 'https://email.seara.com.br/owa/*'];

async function chamar(corpo, chave) {
  try {
    const r = await fetch(URL_FILA, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corpo, chave }) });
    return { status: r.status, json: await r.json().catch(() => null) };
  } catch (e) { return { status: 0, erro: String(e.message) }; }
}

// Sem aba do Outlook e com e-mails na fila: abre o Outlook em segundo plano. A aba fica aberta enquanto houver movimento
// (OTP chega em segundos) e o content.js pede para fechar depois de 10 min sem itens. Abas do usuario nunca sao fechadas.
async function checar() {
  const { chave, owaOrigem = 'https://outlook.cloud.microsoft', abertaEm = 0 } = await chrome.storage.local.get(['chave', 'owaOrigem', 'abertaEm']);
  const { tabCriada, viva } = await chrome.storage.session.get(['tabCriada', 'viva']);
  if (tabCriada && !viva && Date.now() - abertaEm > 2 * 60 * 1000) { await chrome.tabs.remove(tabCriada).catch(() => {}); await chrome.storage.session.remove('tabCriada'); return; }   // login parado: nao carregou
  const abas = await chrome.tabs.query({ url: PADROES });
  if (abas.length) {   // timers de aba em segundo plano sao freados: acorda o agente por mensagem
    for (const t of abas) chrome.tabs.sendMessage(t.id, { tipo: 'ciclo' }).catch(() => {});
    return;
  }
  if (!chave) return;
  const r = await chamar({ acao: 'listar' }, chave);
  if (r.status !== 200 || !r.json || !(r.json.itens || []).length) return;
  const t = await chrome.tabs.create({ url: owaOrigem + (owaOrigem.endsWith('/owa') ? '/#path=/mail' : '/mail/'), active: false });
  await chrome.storage.session.set({ tabCriada: t.id, viva: false });
  await chrome.storage.local.set({ abertaEm: Date.now() });
}

const garantirAlarme = async () => { if (!(await chrome.alarms.get('fila'))) chrome.alarms.create('fila', { periodInMinutes: 0.5 }); };
// Checa a versao publicada; com a pasta ja autorizada, aplica e recarrega sozinha. Senao, marca o icone com "↑" (1 clique no icone atualiza).
async function checarVersao() {
  try {
    const pub = await versaoPublicada(), atual = chrome.runtime.getManifest().version;
    if (!maisNova(pub.versao, atual)) { await chrome.storage.local.remove(['nova', 'erroUpd']); chrome.action.setBadgeText({ text: '' }); return; }
    await chrome.storage.local.set({ nova: pub.versao });
    chrome.action.setBadgeText({ text: '↑' }); chrome.action.setBadgeBackgroundColor({ color: '#c60' });
    const dir = await PastaDB.pegar();
    const ocupadas = await Promise.all((await chrome.tabs.query({ url: PADROES })).map((t) => chrome.tabs.sendMessage(t.id, { tipo: 'ocupado' }).catch(() => null)));
    if (ocupadas.some((o) => o && o.ocupado)) return;   // nao recarrega no meio de um envio (evita e-mail duplicado)
    if (dir && (await dir.queryPermission({ mode: 'readwrite' })) === 'granted' && (await pastaValida(dir))) { await aplicar(pub, dir); chrome.runtime.reload(); }
  } catch (e) { await chrome.storage.local.set({ erroUpd: String(e.message).slice(0, 200) }); }   // aparece no popup; tenta de novo no proximo ciclo
}
// Depois de recarregar, as abas do Outlook ja abertas perderam o agente: injeta de novo.
async function reinjetar() {
  for (const t of await chrome.tabs.query({ url: PADROES })) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content.js'] }).catch(() => {});
  for (const t of await chrome.tabs.query({ url: 'https://controladoria-cds.github.io/assinaturas/*' })) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['app.js'] }).catch(() => {});
}
const iniciar = () => { garantirAlarme(); chrome.alarms.get('versao').then((a) => { if (!a) chrome.alarms.create('versao', { delayInMinutes: 1, periodInMinutes: 60 }); }); };
chrome.runtime.onInstalled.addListener(() => { iniciar(); reinjetar(); });
chrome.runtime.onStartup.addListener(iniciar);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'fila') checar(); else if (a.name === 'versao') checarVersao(); });

chrome.runtime.onMessage.addListener((msg, sender, responder) => {
  if (msg && msg.tipo === 'dormir') { setTimeout(() => responder(true), Math.min(Number(msg.ms) || 0, 20000)); return true; }
  if (msg && msg.tipo === 'viva' && sender.tab) {
    chrome.storage.session.get('tabCriada').then(({ tabCriada }) => { if (tabCriada === sender.tab.id) chrome.storage.session.set({ viva: true }); });
    return;
  }
  if (msg && msg.tipo === 'vazio' && sender.tab) {
    chrome.storage.session.get('tabCriada').then(({ tabCriada }) => { if (tabCriada === sender.tab.id) { chrome.tabs.remove(tabCriada).catch(() => {}); chrome.storage.session.remove('tabCriada'); } });
    return;
  }
  if (msg && msg.tipo === 'salvarChave') {   // vem do app (app.js): testa no servidor e guarda
    (async () => {
      if (!/^tt_[0-9a-f]{64}$/i.test(String(msg.chave))) return responder({ ok: false, erro: 'formato' });
      const r = await chamar({ acao: 'ok', id: '00000000-0000-0000-0000-000000000000' }, msg.chave);   // 401 = recusada; 404 = aceita
      if (r.status === 401 || !r.status) return responder({ ok: false, erro: r.status ? 'recusada' : 'sem_conexao' });
      await chrome.storage.local.set({ chave: msg.chave });
      responder({ ok: true });
    })();
    return true;
  }
  if (msg && msg.tipo === 'checarVersao') { checarVersao().then(() => responder(true)); return true; }
  if (!msg || msg.tipo !== 'fila') return;
  (async () => {
    const { chave } = await chrome.storage.local.get('chave');
    const k = msg.chave || chave;
    if (!k) return responder({ status: 0, erro: 'SEM_CHAVE' });
    try {
      const r = await fetch(URL_FILA, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...msg.corpo, chave: k }) });
      responder({ status: r.status, json: await r.json().catch(() => null) });
    } catch (e) { responder({ status: 0, erro: String(e.message) }); }
  })();
  return true;
});
