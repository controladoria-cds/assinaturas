(() => {
  if (window.__ttAg) {
    if (!window.__ttAg.parar) { alert('Agente de uma versao antiga ainda ligado nesta aba. Recarregue o Outlook (F5) e clique no favorito de novo.'); return; }
    window.__ttAg.parar();
  }
  if (!/^\/mail\//.test(location.pathname) || /deeplink/.test(location.pathname)) { alert('Abra a caixa de entrada do Outlook web e clique no favorito la.'); return; }
  const PONTE_URL = 'https://controladoria-cds.github.io/termos-treinamento-spa/ponte.html', PONTE_ORIGEM = 'https://controladoria-cds.github.io';
  const INTERVALO_MS = 5000;
  // O CSP do Outlook bloqueia o Supabase: um iframe invisivel com a ponte (origem do app) faz as chamadas da fila.
  let chave = localStorage.getItem('tt_chave') || '';
  if (!chave) { chave = (prompt('Chave do agente (tt_...). Gere em Agente de e-mail, no app:') || '').trim(); if (!chave) return; }
  const pf = document.createElement('iframe');
  pf.style.cssText = 'position:fixed;left:-9999px;top:0;width:10px;height:10px;border:0';
  pf.src = PONTE_URL + '?v=' + Date.now();   // GitHub Pages cacheia ~10 min
  document.body.appendChild(pf);
  const ponte = pf.contentWindow;
  let salva = !!localStorage.getItem('tt_chave'), avisou = false, ocupado = false, precisaClique = false, modo = 'iframe', frame = null, popup = null, timer = null;
  const enviados = new Set();
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const ate = async (fn, ms) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { const v = fn(); if (v) return v; } catch (e) {} await esperar(300); } return null; };
  const rot = (e) => (e.getAttribute('aria-label') || '').trim();
  const achar = (d, sel, rx) => [...d.querySelectorAll(sel)].find((e) => rx.test(rot(e)));
  const RX_CORPO = /^(Corpo da mensagem|Message body)$/, RX_ENVIAR = /^(Enviar|Send)$/, RX_ASSUNTO = /^(Assunto|Add a subject)$/, RX_PARA = /^(Para|To)$/;
  const contar = (d, n) => d.body.textContent.split(n).length - 1;

  let pronta = false, seq = 0;
  const pend = new Map();
  window.addEventListener('message', (e) => {
    if (e.origin !== PONTE_ORIGEM) return;
    const d = e.data || {};
    if (d.tipo === 'pong') pronta = true;
    if (d.tipo === 'resp' && pend.has(d.n)) { pend.get(d.n)(d.res); pend.delete(d.n); }
  });
  const ligarPonte = async () => {
    for (let i = 0; i < 20 && !pronta; i++) { ponte.postMessage({ tipo: 'ping' }, PONTE_ORIGEM); await ate(() => pronta, 500); }
    return pronta;
  };
  const fila = async (corpo) => {
    if (!pf.isConnected) throw new Error('PONTE');
    const n = ++seq;
    const res = await new Promise((ok, no) => {
      pend.set(n, ok);
      ponte.postMessage({ tipo: 'fila', n, corpo: { ...corpo, chave } }, PONTE_ORIGEM);
      setTimeout(() => { if (pend.delete(n)) no(new Error('ponte sem resposta')); }, 20000);
    });
    if (res.status === 401) throw new Error('CHAVE_INVALIDA');
    if (res.status !== 200 || !res.json) throw new Error('fila ' + (res.status || res.erro));
    if (!salva) { localStorage.setItem('tt_chave', chave); salva = true; }
    return res.json;
  };

  const janela = () => {
    if (modo === 'iframe') {
      if (!frame) {
        frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:1100px;height:800px;border:0';
        document.body.appendChild(frame);
      }
      return frame.contentWindow;
    }
    return popup;
  };

  // true = enviado e confirmado; false = cliquei em Enviar mas nao confirmei; lanca = falhou ANTES de clicar (seguro tentar de novo ou marcar erro).
  const enviarUI = async (m) => {
    const para = String(m.para).split(/[;,]/).map((s) => s.trim()).filter(Boolean).join(';');
    const url = location.origin + '/mail/deeplink/compose?to=' + encodeURIComponent(para) + '&subject=' + encodeURIComponent(m.assunto) + '&body=' + encodeURIComponent(m.corpo);
    if (url.length > 7500) throw new Error('Mensagem longa demais para o link de redacao');
    const w = janela();
    w.location.replace('about:blank'); await esperar(500); w.location.replace(url);
    const d = await ate(() => { const dd = w.document; return achar(dd, '[contenteditable]', RX_CORPO) && achar(dd, 'button', RX_ENVIAR) ? dd : null; }, 30000);
    if (!d) throw new Error('JANELA');
    if (!(await ate(() => { const a = achar(d, 'input', RX_ASSUNTO); return a && a.value === m.assunto; }, 10000))) throw new Error('Assunto nao foi preenchido');
    if (!(await ate(() => /@/.test(achar(d, '[contenteditable]', RX_PARA).textContent), 10000))) throw new Error('Destinatario nao foi preenchido');
    if (m.anexo) {
      const bin = atob(m.anexo.b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const dt = new w.DataTransfer(); dt.items.add(new w.File([bytes], m.anexo.nome, { type: 'application/pdf' }));
      const antes = contar(d, m.anexo.nome);
      let entrou = false;
      for (const inp of [...d.querySelectorAll('input[type=file]')].filter((i) => !/image/i.test(i.accept || ''))) {
        inp.files = dt.files; inp.dispatchEvent(new w.Event('change', { bubbles: true }));
        if (await ate(() => contar(d, m.anexo.nome) > antes, 8000)) { entrou = true; break; }
      }
      if (!entrou) throw new Error('Anexo nao entrou na mensagem');
      await esperar(2500);
    }
    const bt = achar(d, 'button', RX_ENVIAR);
    if (!bt) throw new Error('Botao Enviar sumiu');
    if (!(await ate(() => !bt.disabled && bt.getAttribute('aria-disabled') !== 'true', 8000))) throw new Error('Botao Enviar desabilitado');
    bt.click();
    return !!(await ate(() => !achar(w.document, '[contenteditable]', RX_CORPO), 20000));
  };

  const badge = document.createElement('div');
  const txt = document.createElement('span'), x = document.createElement('span');
  x.textContent = '  [parar]'; x.style.cssText = 'margin-left:8px;text-decoration:underline;cursor:pointer';
  badge.append(txt, x);
  badge.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;color:#fff;padding:6px 10px;border-radius:6px;font:12px sans-serif';
  const estado = (t, cor) => { txt.textContent = t; badge.style.background = cor; };
  estado('Termos: agente ligado', '#0a6');
  document.body.appendChild(badge);
  const parar = (msg) => { clearInterval(timer); badge.remove(); if (frame) frame.remove(); pf.remove(); delete window.__ttAg; if (msg) alert(msg); };
  x.onclick = (e) => { e.stopPropagation(); parar(); };
  txt.onclick = () => {
    if (!precisaClique) return;
    popup = window.open('about:blank', 'ttcompose', 'width=1000,height=800');
    if (!popup) { alert('O navegador bloqueou a janela. Permita popups para o Outlook e clique de novo.'); return; }
    precisaClique = false; estado('Termos: enviando...', '#0a6'); ciclo();
  };

  const ciclo = async () => {
    if (ocupado || precisaClique) return;
    if (modo === 'popup' && (!popup || popup.closed)) { precisaClique = true; estado('Termos: e-mails na fila. Clique aqui para enviar', '#c60'); return; }
    ocupado = true;
    try {
      const res = await fila({ acao: 'listar' });
      for (const it of res.itens || []) {
        const id = String(it.id);
        try {
          if (!enviados.has(id)) {
            let r;
            try { r = await enviarUI(it); }
            catch (e) {
              if (e.message === 'JANELA' && modo === 'iframe') { modo = 'popup'; if (frame) { frame.remove(); frame = null; } precisaClique = true; estado('Termos: e-mails na fila. Clique aqui para enviar', '#c60'); break; }
              if (e.message === 'JANELA') { precisaClique = true; estado('Termos: janela de redacao falhou. Clique aqui para tentar', '#c60'); break; }
              await fila({ acao: 'erro', id, erro: String(e.message).slice(0, 250) }); continue;
            }
            if (!r) { await fila({ acao: 'erro', id, erro: 'Clicou em Enviar mas nao confirmei; confira Itens Enviados' }); continue; }
            enviados.add(id);
          }
          await fila({ acao: 'ok', id });
          enviados.delete(id);
        } catch (e) { if (e.message === 'CHAVE_INVALIDA') throw e; }
      }
      if (!precisaClique) estado('Termos: agente ligado', '#0a6');
    } catch (e) {
      if (e.message === 'CHAVE_INVALIDA') { localStorage.removeItem('tt_chave'); parar('Chave invalida: gere outra no app e clique no favorito de novo.'); }
      else if (e.message === 'PONTE') { clearInterval(timer); estado('Termos: ponte removida. Clique no favorito de novo', '#c60'); }
      else if (!avisou) { avisou = true; estado('Termos: sem conexao com o servidor (' + e.message + ')', '#c60'); }
    } finally { ocupado = false; }
  };
  window.__ttAg = { parar };
  estado('Termos: ligando a ponte...', '#c60');
  ligarPonte().then((ok) => {
    if (!ok) { parar('A ponte (iframe) nao respondeu. Confira se ponte.html esta publicado e recarregue o Outlook.'); return; }
    estado('Termos: agente ligado', '#0a6');
    timer = setInterval(ciclo, INTERVALO_MS);
    ciclo();
  });
})();
