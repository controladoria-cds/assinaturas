(() => {
  const OWA = /^\/owa\//.test(location.pathname), BASE = OWA ? '/owa' : '';   // email.seara.com.br (Exchange local) fica em /owa/
  if (!(OWA || /^\/mail\//.test(location.pathname)) || /deeplink/.test(location.pathname) || /action\/compose/.test(location.search + location.hash) || window.top !== window) return;
  const eu = Symbol(); window.__ttAg = eu;   // a instancia mais nova vence (reinjecao depois de atualizar a extensao); as antigas param
  const INTERVALO_MS = 5000;
  let avisou = false, ocupado = false, precisaClique = false, modo = 'iframe', frame = null, popup = null, parado = false;
  let ultimo = Date.now();
  const enviados = new Set();
  chrome.storage.local.set({ owaOrigem: location.origin + BASE });
  // Espera pelo service worker: timers de abas em segundo plano sao freados pelo navegador (ate 1 min por espera).
  const esperar = (ms) => chrome.runtime.sendMessage({ tipo: 'dormir', ms }).catch(() => new Promise((r) => setTimeout(r, ms)));
  const ate = async (fn, ms) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { const v = fn(); if (v) return v; } catch (e) {} await esperar(300); } return null; };
  const rot = (e) => (e.getAttribute('aria-label') || '').trim();
  const achar = (d, sel, rx) => [...d.querySelectorAll(sel)].find((e) => rx.test(rot(e)));
  const RX_CORPO = /^(Corpo da mensagem|Message body)$/, RX_ENVIAR = /^(Enviar|Send)$/, RX_ASSUNTO = /^(Assunto|Add a subject)$/, RX_PARA = /^(Para|To)$/;
  const contar = (d, n) => d.body.textContent.split(n).length - 1;

  // Corpo em texto puro vira HTML: o Outlook nao transforma URL em link sozinho. Link de assinatura vira botao; os demais viram link.
  // Layout em tabelas com estilos inline (o editor do Outlook descarta display/padding no <a>; o botao e uma celula colorida). Paragrafos = blocos separados por linha em branco.
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const IMG = 'https://controladoria-cds.github.io/assinaturas/img/';   // logos hospedadas no Pages; PNG porque o Outlook nao le webp em todos os clientes
  const FONTE ='font-family:Segoe UI,Arial,sans-serif;';
  // Botao = imagem (o Outlook desktop dobra a altura de botoes em tabela). Sem as imagens carregadas aparece so o link de reserva logo abaixo.
  const botao = (u) => '<div style="margin:22px 0 8px"><a href="' + esc(u) + '"><img src="' + IMG + 'botao-assinar-1.png" width="230" height="46" alt="Assinar documento" style="display:block;border:0;width:230px;height:46px"></a></div><div style="font-size:12px;color:#6b7280;margin:0 0 6px">Se o botão não aparecer, use este link: <a href="' + esc(u) + '" style="color:#d71920">abrir página de assinatura</a></div>';
  const html = (t) => {
    const paras = String(t).trim().split(/\n\s*\n/).map((p) => p.split('\n'));
    const blocos = paras.map((ls, i) => ls.map((l) => {
      const m = l.match(/https?:\/\/\S+/);
      if (m) {
        if (/#\/assinar\//.test(m[0])) return botao(m[0]);
        const pre = l.slice(0, m.index).replace(/[:\s]+$/, '');
        return '<div style="margin:6px 0">' + (pre ? esc(pre) + ': ' : '') + '<a href="' + esc(m[0]) + '" style="color:#d71920;font-weight:bold">' + (/#\/verificar\//.test(m[0]) ? 'Verificar autenticidade' : esc(m[0])) + '</a></div>';
      }
      if (/^Prazo:/.test(l)) return '<div style="margin:6px 0;padding:10px 14px;background:#fff4e0;border-left:4px solid #e08a00;color:#7a4a00;font-weight:bold">' + esc(l) + '</div>';
      const css = i === 0 ? 'font-size:18px;font-weight:bold;margin:0 0 4px' : i === paras.length - 1 && paras.length > 2 ? 'font-size:12px;color:#6b7280;margin:18px 0 0' : 'margin:6px 0';
      return '<div style="' + css + '">' + esc(l) + '</div>';
    }).join(''));
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:720px;border:1px solid #e1e5ea;border-radius:8px;border-collapse:separate">'
      + '<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:22px 36px;border-bottom:4px solid #d71920"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
      + '<td align="left"><img src="' + IMG + 'email-seara-2.png" height="58" alt="Seara" style="height:58px;border:0"></td>'
      + '<td align="right"><img src="' + IMG + 'email-controladoria-2.png" height="66" alt="Controladoria Administrativa CDs" style="height:66px;border:0"></td></tr></table></td></tr>'
      + '<tr><td bgcolor="#f3f4f6" style="background:#f3f4f6;padding:10px 36px;' + FONTE + 'color:#4b5563;font-size:12px;font-weight:bold;letter-spacing:1.5px">ASSINATURA ELETRÔNICA</td></tr>'
      + '<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:34px 36px;' + FONTE + 'color:#1f2937;font-size:16px;line-height:1.6">' + blocos.join('<div style="height:10px"></div>') + '</td></tr>'
      + '<tr><td bgcolor="#f3f4f6" style="background:#f3f4f6;padding:16px 36px;' + FONTE + 'color:#6b7280;font-size:12px;line-height:1.5">Enviado pelo sistema Assinaturas<br>Seara &middot; Controladoria Administrativa CDs</td></tr></table>';
  };

  const fila = async (corpo) => {
    const res = await chrome.runtime.sendMessage({ tipo: 'fila', corpo });
    if (!res) throw new Error('extensao sem resposta');
    if (res.erro === 'SEM_CHAVE') throw new Error('SEM_CHAVE');
    if (res.status === 401) throw new Error('CHAVE_INVALIDA');
    if (res.status !== 200 || !res.json) throw new Error('fila ' + (res.status || res.erro));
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

  // true = enviado e confirmado; false = cliquei em Enviar mas nao confirmei; lanca = falhou ANTES de clicar.
  const enviarUI = async (m) => {
    const para = String(m.para).split(/[;,]/).map((s) => s.trim()).filter(Boolean).join(';');
    const url = location.origin + (OWA ? '/owa/?path=/mail/action/compose&to=' : '/mail/deeplink/compose?to=') + encodeURIComponent(para) + '&subject=' + encodeURIComponent(m.assunto) + '&body=' + encodeURIComponent(m.corpo);   // o link de redacao so aceita texto puro; o HTML entra depois, direto no editor
    if (url.length > 7500) throw new Error('Mensagem longa demais para o link de redacao');
    const w = janela();
    w.location.replace('about:blank'); await esperar(500); w.location.replace(url);
    const d = await ate(() => { const dd = w.document; return achar(dd, '[contenteditable]', RX_CORPO) && achar(dd, 'button', RX_ENVIAR) ? dd : null; }, 30000);
    if (!d) throw new Error('JANELA');
    if (!(await ate(() => { const a = achar(d, 'input', RX_ASSUNTO); return a && a.value === m.assunto; }, 10000))) throw new Error('Assunto nao foi preenchido');
    if (!(await ate(() => /@/.test(achar(d, '[contenteditable]', RX_PARA).textContent), 10000))) throw new Error('Destinatario nao foi preenchido');
    // Troca o texto puro pelo HTML (links e botao). Se o editor recusar, fica o texto puro que ja esta la.
    try {
      const ed = achar(d, '[contenteditable]', RX_CORPO);
      ed.focus(); d.execCommand('selectAll'); d.execCommand('insertHTML', false, html(m.corpo));
      await esperar(500);
      if (!ed.querySelector('a[href]')) { d.execCommand('selectAll'); d.execCommand('insertText', false, m.corpo); }
    } catch (e) {}
    if (m.anexo) {
      const nome = m.anexo.nome, bin = atob(m.anexo.b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const dt = new w.DataTransfer(); dt.items.add(new w.File([bytes], nome, { type: 'application/pdf' }));
      const antes = contar(d, nome);
      const entrou = (ms) => ate(() => contar(d, nome) > antes || [...d.querySelectorAll('[aria-label],[title]')].some((e) => (e.getAttribute('aria-label') || e.title || '').includes(nome)), ms);
      const tentativas = [];
      // 1) coloca o arquivo nos inputs de arquivo ja presentes na tela
      for (const inp of [...d.querySelectorAll('input[type=file]')].filter((i) => !/image/i.test(i.accept || ''))) {
        inp.files = dt.files; inp.dispatchEvent(new w.Event('change', { bubbles: true }));
        if (await entrou(4000)) { tentativas.length = 0; break; }
      }
      if (await entrou(500)) tentativas.length = 0; else tentativas.push('inputs');
      // 2) solta o arquivo sobre a mensagem, como arrastar e soltar
      if (tentativas.length) {
        const alvo = achar(d, '[contenteditable]', RX_CORPO);
        for (const t of ['dragenter', 'dragover', 'drop']) alvo.dispatchEvent(new w.DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
        if (await entrou(6000)) tentativas.length = 0; else tentativas.push('soltar');
      }
      // 3) Anexar arquivo > Procurar neste computador, capturando o input que o Outlook tenta abrir
      if (tentativas.length) {
        const orig = w.HTMLInputElement.prototype.click; let cap = null;
        w.HTMLInputElement.prototype.click = function () { if (this.type === 'file') { cap = this; return; } return orig.apply(this, arguments); };
        try {
          const bt = achar(d, 'button', /^(Anexar arquivo|Attach file)$/);
          if (bt) {
            bt.click();
            const item = await ate(() => [...d.querySelectorAll('[role=menuitem],button')].find((e) => /Procurar neste computador|Browse this computer|Computador/i.test(rot(e) + ' ' + e.textContent)), 3000);
            if (item) item.click();
            if (await ate(() => cap, 3000)) { cap.files = dt.files; cap.dispatchEvent(new w.Event('change', { bubbles: true })); }
          }
        } finally { w.HTMLInputElement.prototype.click = orig; }
        if (await entrou(6000)) tentativas.length = 0; else tentativas.push('menu');
      }
      if (tentativas.length) throw new Error('Anexo nao entrou (testei: ' + tentativas.join(', ') + ')');
      await esperar(2500);
    }
    const bt = achar(d, 'button', RX_ENVIAR);
    if (!bt) throw new Error('Botao Enviar sumiu');
    if (!(await ate(() => !bt.disabled && bt.getAttribute('aria-disabled') !== 'true', 8000))) throw new Error('Botao Enviar desabilitado');
    bt.click();
    return !!(await ate(() => !achar(w.document, '[contenteditable]', RX_CORPO), 20000));
  };

  document.getElementById('tt-badge')?.remove();   // sobra de uma versao anterior da extensao
  const badge = document.createElement('div'); badge.id = 'tt-badge';
  const txt = document.createElement('span'), x = document.createElement('span');
  x.textContent = '  [pausar]'; x.style.cssText = 'margin-left:8px;text-decoration:underline;cursor:pointer';
  badge.append(txt, x);
  badge.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;color:#fff;padding:6px 10px;border-radius:6px;font:12px sans-serif';
  const estado = (t, cor) => { txt.textContent = t; badge.style.background = cor; };
  estado('Termos: agente ligado', '#0a6');
  document.body.appendChild(badge);
  x.onclick = (e) => { e.stopPropagation(); parado = !parado; x.textContent = parado ? '  [retomar]' : '  [pausar]'; estado(parado ? 'Termos: pausado' : 'Termos: agente ligado', parado ? '#666' : '#0a6'); };
  txt.onclick = () => {
    if (!precisaClique) return;
    popup = window.open('about:blank', 'ttcompose', 'width=1000,height=800');
    if (!popup) { alert('O navegador bloqueou a janela. Permita popups para o Outlook e clique de novo.'); return; }
    precisaClique = false; estado('Termos: enviando...', '#0a6'); ciclo();
  };

  const ciclo = async () => {
    if (window.__ttAg !== eu || !chrome.runtime?.id) return;
    if (ocupado || precisaClique || parado) return;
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
            if (!r) { await fila({ acao: 'erro', id, definitivo: true, erro: 'Clicou em Enviar mas nao confirmei; confira Itens Enviados' }); continue; }
            enviados.add(id);
          }
          await fila({ acao: 'ok', id });
          enviados.delete(id);
        } catch (e) { if (e.message === 'CHAVE_INVALIDA') throw e; }
      }
      if ((res.itens || []).length || precisaClique) ultimo = Date.now();
      else if (Date.now() - ultimo > 10 * 60 * 1000) chrome.runtime.sendMessage({ tipo: 'vazio' });   // se esta aba foi aberta pela extensao, ela fecha
      if (!precisaClique) { avisou = false; estado('Termos: agente ligado', '#0a6'); }
    } catch (e) {
      if (e.message === 'SEM_CHAVE') estado('Termos: cole a chave no icone da extensao', '#c60');
      else if (e.message === 'CHAVE_INVALIDA') estado('Termos: chave invalida. Cole outra no icone da extensao', '#c60');
      else if (!avisou) { avisou = true; estado('Termos: sem conexao com o servidor (' + e.message + ')', '#c60'); }
    } finally { ocupado = false; }
  };
  chrome.runtime.onMessage.addListener((m, s, r) => { if (m && m.tipo === 'ciclo') ciclo(); if (m && m.tipo === 'ocupado') r({ ocupado }); });
  chrome.runtime.sendMessage({ tipo: 'viva' });
  (async () => { while (window.__ttAg === eu && chrome.runtime?.id) { await ciclo(); await esperar(INTERVALO_MS); } })();
})();
