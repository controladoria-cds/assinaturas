// Faz as chamadas da fila (o CSP do Outlook bloqueia o Supabase na pagina). A chave fica so em chrome.storage.local.
const URL_FILA = 'https://yegeicxbztlgkxlugcim.supabase.co/functions/v1/fila';

const PADROES = ['https://outlook.cloud.microsoft/mail/*', 'https://outlook.office.com/mail/*', 'https://outlook.office365.com/mail/*'];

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
  const t = await chrome.tabs.create({ url: owaOrigem + '/mail/', active: false });
  await chrome.storage.session.set({ tabCriada: t.id, viva: false });
  await chrome.storage.local.set({ abertaEm: Date.now() });
}

const garantirAlarme = async () => { if (!(await chrome.alarms.get('fila'))) chrome.alarms.create('fila', { periodInMinutes: 0.5 }); };
chrome.runtime.onInstalled.addListener(garantirAlarme);
chrome.runtime.onStartup.addListener(garantirAlarme);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'fila') checar(); });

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
