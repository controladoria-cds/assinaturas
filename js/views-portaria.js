// Termos Portaria: termo de entrega preenchido na tela -> PDF -> quem envia e quem recebe assinam.
// O PDF final volta por e-mail a quem enviou (dono do documento + enviar_para; ver _shared/finalizar.ts).
window.TT = window.TT || {};
TT.V = TT.V || {};
(function (TT) {
  const { h, st, DOC, BOX_W } = TT.u;
  const $ = (s) => document.querySelector(s);
  const TITULO = "Entrega de documentos e encomendas - Portaria";
  const DECLARACOES = [
    "Conferi os itens no ato do recebimento e eles correspondem à descrição acima, salvo o registrado em Ressalvas.",
    "A partir do recebimento, sou responsável pela guarda ou pelo encaminhamento ao destinatário final.",
    "Tratarei os documentos e as informações recebidas com sigilo, conforme a Lei nº 13.709/2018 (LGPD).",
  ];
  const ABERTURA = "Eu, {{nome}}, do setor {{setor}}, declaro que recebi em {{data}} o(s) item(ns) abaixo:";
  const TERMO = `${ABERTURA}

Descrição: {{descricao}}
Quantidade: {{quantidade}}
Entregue por: {{entregue_por}}
Ressalvas: {{ressalvas}}

Declaro que:
${DECLARACOES.map((d, i) => `${i + 1}. ${d}`).join("\n")}`;
  const X_ENVIA = 56, X_RECEBE = 595 - 56 - BOX_W; // carimbos; a altura é TT.pdf.Y_ASSINATURA
  const logo = async (n) => {
    const r = await fetch(`img/pdf-${n}.png`);
    if (!r.ok) throw new Error("Não foi possível carregar o logo do termo. Recarregue a página.");
    return r.arrayBuffer();
  };

  // [name, rótulo, atributos]
  const GRUPOS = [
    ["Quem envia", [
      ["entregue_por", "Entregue por", 'maxlength="120"'],
      ["email_envia", "E-mail de quem envia", 'type="email" maxlength="160" spellcheck="false"'],
    ]],
    ["Quem recebe", [
      ["nome", "Nome", 'maxlength="120"'],
      ["email", "E-mail", 'type="email" maxlength="160" spellcheck="false"'],
      ["setor", "Setor", 'maxlength="80"'],
    ]],
    ["Entrega", [
      ["data", "Data", 'type="date"'],
      ["descricao", "Descrição", 'maxlength="600"'],
      ["quantidade", "Quantidade", 'type="number" min="1" step="1" inputmode="numeric"'],
      ["ressalvas", "Ressalvas", 'maxlength="600"'],
    ]],
  ];
  const CAMPOS = GRUPOS.flatMap((g) => g[1]);

  TT.V.portaria = async (p, q, el) => {
    TT.titulo("Termos Portaria");
    const d = new Date(); // data local; toISOString() viraria o dia à noite
    const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const eu = TT.sessao || {};
    el.innerHTML = h`<div class="cabeca"><div><h1>Termos Portaria</h1><p class="sub">Preencha, confira o termo e envie. Quem entrega e quem recebe assinam.</p></div></div>
      <form id="form-portaria" novalidate autocomplete="off">
        <ul class="msgs" id="erros" role="alert" hidden></ul>
        <div class="portaria">
          <div>${GRUPOS.map(([titulo, campos]) => h`<section class="cartao" aria-label="${titulo}"><div class="cartao-cab c-cinza"><h2>${titulo}</h2></div><div class="cartao-corpo">
            ${campos.map(([n, rot, attr]) => h`<div class="campo"><label for="p-${n}">${rot}</label>${n === "descricao" || n === "ressalvas"
              ? h`<textarea id="p-${n}" name="${n}" rows="3" required ${TT.u.raw(attr)}></textarea>`
              : h`<input id="p-${n}" name="${n}" required ${TT.u.raw(attr)}>`}</div>`)}
          </div></section>`)}</div>
          <section class="cartao" aria-labelledby="p-titulo"><div class="cartao-cab c-azul"><h2 id="p-titulo">${TITULO}</h2></div><div class="cartao-corpo"><div class="termo" id="p-termo"></div></div></section>
        </div>
        <div class="acoes"><button class="btn btn-acao" id="p-enviar">Enviar para assinatura</button><button type="button" class="btn" id="p-ver">Prévia</button>${eu.portaria ? "" : h`<a class="btn" href="#/">Cancelar</a>`}</div>
      </form>
      <section id="resultado" aria-live="polite"></section>`.s;

    const form = $("#form-portaria"), erros = $("#erros"), res = $("#resultado");
    const ler = () => Object.fromEntries(CAMPOS.map(([n]) => [n, $(`#p-${n}`).value.trim().replace(/\s+/g, " ")]));
    const texto = (v) => TT.pdf.preencher(TERMO, Object.fromEntries(Object.entries({ ...v, data: v.data.split("-").reverse().join("/") }).map(([k, x]) => [k, x || "______"]))).texto;
    const previa = () => { $("#p-termo").textContent = texto(ler()); };
    const padrao = () => {
      $("#p-entregue_por").value = eu.nome || ""; $("#p-email_envia").value = eu.email || "";
      $("#p-data").value = hoje; $("#p-quantidade").value = "1"; $("#p-ressalvas").value = "Nenhuma";
      previa();
    };
    padrao();
    form.addEventListener("input", previa);
    TT.sujo = () => ["nome", "email", "setor", "descricao"].some((n) => $(`#p-${n}`) && $(`#p-${n}`).value.trim());
    const falha = (l) => { erros.hidden = false; erros.innerHTML = l.map((m) => h`<li class="error">${m}</li>`.s).join(""); erros.scrollIntoView({ block: "nearest" }); };

    // Mesmo PDF na prévia e no envio; na prévia os campos vazios saem como "______".
    const gerar = async (v) => {
      const x = Object.fromEntries(Object.entries(v).map(([k, t]) => [k, t || "______"]));
      const data = v.data ? v.data.split("-").reverse().join("/") : "______";
      return TT.pdf.portaria({ titulo: TITULO, abertura: TT.pdf.preencher(ABERTURA, { ...x, data }).texto, declaracoes: DECLARACOES,
        itens: [["Descrição", x.descricao], ["Quantidade", x.quantidade], ["Entregue por", x.entregue_por], ["Ressalvas", x.ressalvas]],
        envia: x.entregue_por, recebe: x.nome, emitido: hoje.split("-").reverse().join("/") }, { seara: await logo("seara"), ctrl: await logo("controladoria") });
    };

    // Desenha com pdf.js (o visualizador de PDF do navegador nem sempre abre dentro da janela; no celular não abre).
    $("#p-ver").addEventListener("click", TT.acao($("#p-ver"), async () => {
      erros.hidden = true;
      const bytes = await gerar(ler());
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const pdfjs = await import(new URL("vendor/pdfjs/pdf.min.mjs", document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = "vendor/pdfjs/pdf.worker.min.mjs";
      const pagina = await (await pdfjs.getDocument({ data: bytes }).promise).getPage(1);
      const vista = pagina.getViewport({ scale: 2 });
      const tela = document.createElement("canvas");
      tela.width = vista.width;
      tela.height = vista.height;
      tela.setAttribute("role", "img");
      tela.setAttribute("aria-label", "Prévia da página do termo: " + texto(ler()));
      await pagina.render({ canvasContext: tela.getContext("2d"), viewport: vista }).promise;
      const dlg = document.createElement("dialog");
      dlg.className = "dialogo previa";
      dlg.setAttribute("aria-labelledby", "pv-t");
      dlg.innerHTML = h`<form method="dialog"><h2 id="pv-t">Prévia do termo</h2><div class="previa-folha" tabindex="0"></div>
        <div class="acoes"><a class="btn" href="${url}" download="previa-termo-portaria.pdf">Baixar PDF</a><button class="btn btn-acao">Fechar</button></div></form>`.s;
      dlg.querySelector(".previa-folha").append(tela);
      dlg.addEventListener("close", () => { dlg.remove(); URL.revokeObjectURL(url); });
      document.body.append(dlg);
      dlg.showModal();
    }, (m) => falha([m])));

    form.addEventListener("submit", TT.acao($("#p-enviar"), async () => {
      erros.hidden = true;
      res.innerHTML = "";
      const v = ler(), envia = v.email_envia.toLowerCase(), recebe = v.email.toLowerCase();
      const e = CAMPOS.filter(([n]) => !v[n]).map(([n, rot]) => [$(`#p-${n}`), `Preencha: ${rot}.`]);
      for (const n of ["email_envia", "email"]) if (v[n] && !TT.u.emailValido(v[n])) e.push([$(`#p-${n}`), "E-mail inválido."]);
      if (envia && envia === recebe) e.push([$("#p-email"), "Quem envia e quem recebe precisam de e-mails diferentes."]);
      if (v.quantidade && !/^[1-9]\d*$/.test(v.quantidade)) e.push([$("#p-quantidade"), "Quantidade deve ser um número inteiro, a partir de 1."]);
      if (TT.mostrarErros(e, falha)) return;

      const data = v.data.split("-").reverse().join("/");
      const bytes = await gerar(v);
      const carimbo = (x) => ({ cpf: "", pagina: 1, x, y: TT.pdf.Y_ASSINATURA });
      const id = await TT.api.docs.criar({ titulo: `${TITULO} - ${v.nome} - ${data}`, arquivo: new File([bytes], "termo-portaria.pdf", { type: "application/pdf" }),
        ordem: "paralela", prazo: "", tags: ["Portaria"], enviar_para: [envia],
        sigs: [{ nome: v.entregue_por, email: envia, ...carimbo(X_ENVIA) }, { nome: v.nome, email: recebe, ...carimbo(X_RECEBE) }] });
      // O documento já existe: se o envio falhar, o formulário limpa mesmo assim para não duplicar.
      let status = "rascunho", links = [], erro = "";
      try {
        const out = await TT.api.fn("enviar", { acao: "enviar", documento_id: id });
        status = "pendente";
        links = (out.links || []).filter((l) => l.link);
      } catch (err) { erro = TT.erroAmigavel(err, { servidor: true }); }
      form.reset();
      padrao();
      res.innerHTML = h`<section class="cartao" aria-label="Termo gerado"><div class="cartao-cab c-azul"><h2>${erro ? "Termo salvo, mas não enviado" : "Enviado para as duas assinaturas"}</h2></div><div class="cartao-corpo">
        <p>${st(DOC, status)}</p>
        ${erro ? h`<p class="erro">${erro} ${eu.portaria ? "Avise o administrador; o termo ficou salvo como rascunho." : "Abra o documento e envie por lá."}</p>` : h`<p>O PDF assinado chega em ${envia} depois das duas assinaturas.</p>`}
        ${links.map((l) => h`<div class="campo"><label>${l.nome}</label><span class="link-copiar"><input readonly name="link" value="${l.link}" aria-label="Link de assinatura de ${l.nome}" onfocus="this.select()"><button type="button" class="btn btn-peq" data-copiar="${l.link}" aria-label="Copiar link de ${l.nome}">Copiar</button><a class="btn btn-peq" href="${l.link}" target="_blank" rel="noopener" aria-label="Assinar como ${l.nome}">Assinar</a></span></div>`)}
        ${eu.portaria ? "" : h`<p><a href="#/documento/${id}">Abrir documento</a></p>`}</div></section>`.s;
      res.scrollIntoView({ block: "nearest" });
    }, (m, err) => falha([TT.erroAmigavel(err, { servidor: true })])));
  };
})(window.TT);
