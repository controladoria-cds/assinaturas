// Termos Portaria: formulário de entrega -> PDF do termo -> envio para assinatura de quem recebe.
window.TT = window.TT || {};
TT.V = TT.V || {};
(function (TT) {
  const { h, st, DOC } = TT.u;
  const $ = (s) => document.querySelector(s);
  const TERMO = `Eu, {{nome}}, do setor {{setor}}, declaro que recebi em {{data}} o(s) item(ns) abaixo:

Descrição: {{descricao}}
Quantidade: {{quantidade}}
Entregue por: {{entregue_por}}
Ressalvas: {{ressalvas}}

Declaro que:
1. Conferi os itens no ato do recebimento e eles correspondem à descrição acima, salvo o registrado em Ressalvas.
2. A partir do recebimento, sou responsável pela guarda ou pelo encaminhamento ao destinatário final.
3. Tratarei os documentos e as informações recebidas com sigilo, conforme a Lei nº 13.709/2018 (LGPD).`;

  // [name, rótulo, atributos do input]
  const CAMPOS = [
    ["nome", "Nome de quem recebe", 'maxlength="120"'],
    ["email", "E-mail de quem recebe", 'type="email" maxlength="160" spellcheck="false"'],
    ["setor", "Setor", 'maxlength="80"'],
    ["data", "Data da entrega", 'type="date"'],
    ["descricao", "Descrição", 'maxlength="1000"'],
    ["quantidade", "Quantidade", 'type="number" min="1" step="1" inputmode="numeric"'],
    ["entregue_por", "Entregue por", 'maxlength="120"'],
    ["ressalvas", "Ressalvas", 'maxlength="1000"'],
  ];

  TT.V.portaria = async (p, q, el) => {
    TT.titulo("Termos Portaria");
    const d = new Date(); // data local; toISOString() viraria o dia à noite
    const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    el.innerHTML = h`<div class="cabeca"><div><h1>Termos Portaria</h1><p class="sub">Registre a entrega e envie o termo para quem recebeu assinar.</p></div></div>
      <form id="form-portaria" novalidate autocomplete="off">
        <ul class="msgs" id="erros" role="alert" hidden></ul>
        <section class="cartao" aria-label="Dados da entrega"><div class="cartao-corpo">
          ${CAMPOS.map(([n, rot, attr]) => h`<div class="campo"><label for="p-${n}">${rot}</label>${n === "descricao" || n === "ressalvas"
            ? h`<textarea id="p-${n}" name="${n}" rows="3" required ${TT.u.raw(attr)}></textarea>`
            : h`<input id="p-${n}" name="${n}" required ${TT.u.raw(attr)}>`}</div>`)}
        </div></section>
        <div class="acoes"><button class="btn btn-acao" id="p-enviar">Enviar para assinatura</button><a class="btn" href="#/">Cancelar</a></div>
      </form>
      <section id="resultado" aria-live="polite"></section>`.s;

    const form = $("#form-portaria"), erros = $("#erros"), res = $("#resultado");
    const padrao = () => { $("#p-data").value = hoje; $("#p-quantidade").value = "1"; $("#p-ressalvas").value = "Nenhuma"; };
    padrao();
    const sujo = () => ["nome", "email", "setor", "descricao", "entregue_por"].some((n) => $(`#p-${n}`) && $(`#p-${n}`).value.trim());
    TT.sujo = sujo;
    const falha = (l) => { erros.hidden = false; erros.innerHTML = l.map((m) => h`<li class="error">${m}</li>`.s).join(""); erros.scrollIntoView({ block: "nearest" }); };

    form.addEventListener("submit", TT.acao($("#p-enviar"), async () => {
      erros.hidden = true;
      res.innerHTML = "";
      const v = Object.fromEntries(CAMPOS.map(([n]) => [n, $(`#p-${n}`).value.trim()]));
      const e = CAMPOS.filter(([n]) => !v[n]).map(([n, rot]) => [$(`#p-${n}`), `Preencha: ${rot}.`]);
      if (v.email && !TT.u.emailValido(v.email)) e.push([$("#p-email"), "E-mail inválido."]);
      if (v.quantidade && !/^[1-9]\d*$/.test(v.quantidade)) e.push([$("#p-quantidade"), "Quantidade deve ser um número inteiro, a partir de 1."]);
      if (TT.mostrarErros(e, falha)) return;

      const data = v.data.split("-").reverse().join("/"), email = v.email.toLowerCase();
      const bytes = await TT.pdf.texto("Termo de entrega de documentos e encomendas", TT.pdf.preencher(TERMO, { ...v, data }).texto);
      const id = await TT.api.docs.criar({ titulo: `Entrega - ${v.nome} - ${data}`, arquivo: new File([bytes], "termo-portaria.pdf", { type: "application/pdf" }),
        ordem: "paralela", prazo: "", tags: ["Portaria"], enviar_para: [], sigs: [{ nome: v.nome, cpf: "", email }] });
      // O documento já existe: se o envio falhar, o formulário limpa mesmo assim para não duplicar.
      let status = "rascunho", link = "", erro = "";
      try {
        const out = await TT.api.fn("enviar", { acao: "enviar", documento_id: id });
        status = "pendente";
        link = (out.links && out.links[0] && out.links[0].link) || "";
      } catch (err) { erro = TT.erroAmigavel(err, { servidor: true }); }
      form.reset();
      padrao();
      res.innerHTML = h`<section class="cartao" aria-label="Termo gerado"><div class="cartao-cab c-azul"><h2>${erro ? "Termo salvo, mas não enviado" : "Enviado para assinatura"}</h2></div><div class="cartao-corpo">
        <p>${v.nome} (${email}): ${st(DOC, status)}</p>
        ${erro ? h`<p class="erro">${erro} Abra o documento e envie por lá.</p>` : ""}
        ${link ? h`<p class="link-copiar"><input readonly name="link" value="${link}" aria-label="Link de assinatura" onfocus="this.select()"><button type="button" class="btn btn-peq" data-copiar="${link}">Copiar</button></p>` : ""}
        <p><a href="#/documento/${id}">Abrir documento</a></p></div></section>`.s;
      res.scrollIntoView({ block: "nearest" });
    }, (m, err) => falha([TT.erroAmigavel(err, { servidor: true })])));
  };
})(window.TT);
