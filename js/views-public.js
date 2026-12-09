// Telas públicas (sem menu): entrar, verificar, assinar. Autenticadas pelo token do link, nunca por JWT.
// Erros mostrados ao signatário têm texto fixo em pt-BR; o detalhe técnico vai só ao console.
window.TT = window.TT || {};
TT.V = TT.V || {};
(function (TT) {
  const { h, icone, st, DOC, SIG, dh, dd } = TT.u;
  const $ = (s, r = document) => r.querySelector(s);
  const pub = (el, html) => { el.innerHTML = html.s; };
  const CARR = (t) => h`<p class="ajuda" role="status" aria-live="polite">${t}</p>`;
  const copiavel = (txt, rotulo) => h`<div class="bloco-copiar"><p class="mono" translate="no">${txt}</p><button type="button" class="btn btn-peq" data-copiar="${txt}" aria-label="Copiar ${rotulo}">Copiar</button></div>`;

  // ---------- verificar ----------
  TT.V.verificar = async (p, q, el) => {
    const codigo = decodeURIComponent(p[0]).trim().toUpperCase();
    TT.titulo("Verificação de assinatura");
    pub(el, h`<div class="centro"><h1>Verificação de assinatura</h1>${CARR("Consultando…")}</div>`);
    let r = null, falhou = false;
    try { r = await TT.api.fn("verificar", { codigo }); } catch (e) { console.error(e); falhou = e.codigo !== "nao_encontrado" && e.codigo !== "codigo_invalido"; }
    if (!r || !r.documento) {
      pub(el, h`<div class="centro"><h1>Verificação de assinatura</h1>
        <div class="faixa-res faixa-erro" role="status">${icone("i-st-expirado")}${falhou ? "Não foi possível consultar agora" : "Código não encontrado"}</div>
        <p>${falhou ? "Tente de novo em instantes." : `Confira o código (${codigo}) e tente de novo.`}</p></div>`);
      return;
    }
    const d = r.documento, sigs = r.signatarios || [];
    pub(el, h`<div class="centro centro-largo"><h1>Verificação de assinatura</h1>
      <div class="faixa-res faixa-ok" role="status">${icone("i-st-assinado")}Código reconhecido: ${st(DOC, d.status)}</div>
      <div class="grade" style="grid-template-columns:1fr 1fr"><div><span class="rotulo">Código</span><span class="valor">${codigo}</span></div>
        <div><span class="rotulo">Documento</span><span class="valor">${d.titulo}</span></div><div><span class="rotulo">Criado em</span><span class="valor">${dh(d.criado_em)}</span></div></div>
      <table style="margin-top:16px"><thead><tr><th scope="col">Signatário</th><th scope="col">Status</th><th scope="col">Assinado em</th></tr></thead><tbody>
      ${sigs.map((s) => h`<tr><td>${s.nome}</td><td>${st(SIG, s.estado)}</td><td>${s.assinado_em ? dh(s.assinado_em) : "-"}</td></tr>`)}</tbody></table>
      <p class="ajuda">Impressão digital do PDF (SHA‑256):</p>${copiavel(d.hash_sha256, "a impressão digital SHA‑256")}
      <p class="ajuda">Para conferir um arquivo, calcule o SHA‑256 dele ou use <a href="#/validar">Validar documento</a> (equipe).</p></div>`);
  };

  // ---------- assinar ----------
  const MOTIVOS = {
    ja_assinou: ["assinado", "i-st-assinado", "Você já assinou", "Sua assinatura está registrada. Quando todos assinarem, o PDF final será enviado por e-mail."],
    ja_recusou: ["recusado", "i-st-recusado", "Você recusou este documento", ""],
    documento_cancelado: ["expirado", "i-st-expirado", "Documento indisponível", "Foi cancelado. Fale com quem enviou."],
    documento_expirado: ["expirado", "i-st-expirado", "Documento indisponível", "O prazo venceu. Fale com quem enviou."],
    documento_recusado: ["expirado", "i-st-expirado", "Documento indisponível", "Outro signatário recusou este documento."],
    documento_concluido: ["assinado", "i-st-assinado", "Documento concluído", "Todos já assinaram."],
    aguardando_vez: ["enviado", "i-st-enviado", "Ainda não é a sua vez", "Você receberá um e-mail quando puder assinar."],
  };
  TT.V.assinar = async (p, q, el) => {
    const token = decodeURIComponent(p[0]);
    TT.titulo("Assinar documento");
    pub(el, h`<div class="centro centro-largo"><h1>Assinar documento</h1>${CARR("Abrindo o documento…")}</div>`);
    let r;
    try { r = await TT.api.fn("assinar", { acao: "abrir", token }); } catch (e) {
      console.error(e);
      TT.titulo("Link inválido");
      pub(el, h`<div class="centro centro-largo"><h1>Link inválido</h1><p><span class="st st-expirado">${icone("i-st-expirado")}Não foi possível abrir</span></p><p>${TT.erroAmigavel(e)}</p></div>`);
      return;
    }
    const d = r.documento, s = r.signatario;
    TT.titulo(d.titulo);
    if (!r.pode_assinar) {
      const [cls, ic, tit, txt] = MOTIVOS[r.motivo] || ["expirado", "i-st-expirado", "Indisponível", ""];
      pub(el, h`<div class="centro centro-largo"><h1>${d.titulo}</h1><p><span class="st st-${cls}">${icone(ic)}${tit}</span></p><p>${txt}</p>
        ${r.pdf_final_url ? h`<p><a class="btn btn-acao" href="${r.pdf_final_url}">Baixar PDF assinado</a></p>` : ""}
        ${r.pdf_url ? h`<p><a class="btn" href="${r.pdf_url}" target="_blank" rel="noopener">Ver documento</a></p>` : ""}
        ${d.codigo_verificacao && r.motivo === "ja_assinou" ? h`<p class="ajuda">Código de verificação:</p>${copiavel(d.codigo_verificacao, "o código de verificação")}<p><a href="#/verificar/${d.codigo_verificacao}">Abrir a página de verificação</a></p>` : ""}</div>`);
      return;
    }
    pub(el, h`<div class="centro centro-largo"><h1>${d.titulo}</h1>
      <ol class="passos" aria-label="Passos para assinar"><li id="p1" aria-current="step"><b>1</b>Ler</li><li id="p2"><b>2</b>Confirmar</li><li id="p3"><b>3</b>Assinar</li></ol>
      <p class="ajuda">${s.nome}, leia o documento, confirme seu e-mail e assine${d.prazo ? ". Prazo: " + dd(d.prazo) : ""}.</p>
      <ul class="msgs" id="a-msgs" role="alert" hidden></ul>
      <iframe class="visor-pdf" src="${r.pdf_url}" title="Documento a assinar"></iframe>
      <p class="ajuda"><a href="${r.pdf_url}" target="_blank" rel="noopener">Abrir o PDF em outra aba</a> (o link vale poucos minutos).</p>
      <div class="folha-form" id="passo-1">
        <label class="check"><input type="checkbox" id="concordo" name="concordo" autocomplete="off"> Li e concordo com o documento acima</label>
        <div class="acoes acoes-assinar"><button class="btn btn-acao" id="pedir" disabled>Continuar</button></div></div>
      <form class="folha-form" id="passo-2" hidden novalidate>
        <div class="campo"><label for="email-conf">Digite seu e-mail (${s.email_mascarado}) para confirmar</label>
          <input id="email-conf" name="email" type="email" inputmode="email" autocomplete="email" spellcheck="false" required></div>
        <div class="acoes acoes-assinar"><button class="btn btn-acao" id="assinar">Assinar</button></div></form>
      <details class="recusa"><summary>Recusar este documento</summary>
        <div class="campo" style="margin-top:12px"><label for="motivo">Motivo (obrigatório)</label><input id="motivo" name="motivo" autocomplete="off" maxlength="300"></div>
        <div class="campo"><label for="email-rec">Digite seu e-mail (${s.email_mascarado}) para confirmar a recusa</label><input id="email-rec" name="email_recusa" type="email" inputmode="email" autocomplete="email" spellcheck="false"></div>
        <button type="button" class="btn btn-perigo" id="recusar">Recusar</button></details></div>`);
    const resumo = (m, tipo = "error") => { const u = $("#a-msgs"); u.hidden = false; u.setAttribute("role", tipo === "error" ? "alert" : "status"); u.innerHTML = h`<li class="${tipo}">${m}</li>`.s; u.scrollIntoView({ block: "nearest" }); };
    const falhou = (m, err) => resumo(TT.erroAmigavel(err));
    const feito = (html) => pub(el, h`<div class="centro centro-largo"><h1>${d.titulo}</h1>${html}</div>`);
    const chamar = (acao, extra) => TT.api.fn("assinar", { acao, token, ...extra });
    const passo = (n) => [1, 2, 3].forEach((i) => { const li = $("#p" + i); if (n === i) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
    $("#concordo").addEventListener("change", (e) => { $("#pedir").disabled = !e.target.checked; passo(e.target.checked ? 2 : 1); });
    const pedir = () => {
      $("#passo-2").hidden = false;
      $("#passo-1").hidden = true;
      passo(3);
      $("#email-conf").focus();
    };
    $("#pedir").addEventListener("click", pedir);
    $("#passo-2").addEventListener("submit", TT.acao($("#assinar"), async () => {
      const email = $("#email-conf").value.trim();
      if (TT.mostrarErros(TT.u.emailValido(email) ? [] : [[$("#email-conf"), "Digite seu e-mail."]], (l) => resumo(l.join(" ")))) return;
      const o = await chamar("confirmar_assinatura", { email });
      const cod = o.codigo_verificacao || d.codigo_verificacao;
      feito(h`<p><span class="st st-assinado">${icone("i-st-assinado")}Assinatura registrada</span></p>
        <p>${o.concluido ? "Todos assinaram: o PDF final será enviado por e-mail." : "Quando os demais assinarem, o PDF final será enviado por e-mail."}</p>
        <p class="ajuda">Guarde seu código de verificação:</p>${copiavel(cod, "o código de verificação")}<p><a href="#/verificar/${cod}">Abrir a página de verificação</a></p>`);
    }, falhou));
    $("#recusar").addEventListener("click", TT.acao($("#recusar"), async () => {
      const motivo = $("#motivo").value.trim();
      if (TT.mostrarErros(motivo ? [] : [[$("#motivo"), "Informe o motivo da recusa."]], (l) => resumo(l.join(" ")))) return;
      const email = $("#email-rec").value.trim();
      if (TT.mostrarErros(TT.u.emailValido(email) ? [] : [[$("#email-rec"), "Digite seu e-mail para confirmar a recusa."]], (l) => resumo(l.join(" ")))) return;
      if (!(await TT.dialogo({ titulo: "Recusar este documento?", texto: "A recusa encerra o documento para todos os signatários.", confirmar: "Recusar", perigo: true }))) return;
      await chamar("recusar", { motivo, email });
      feito(h`<p><span class="st st-recusado">${icone("i-st-recusado")}Você recusou este documento</span></p><p>O envio foi encerrado para todos.</p>`);
    }, falhou));
  };
})(window.TT);
