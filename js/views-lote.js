// Gerar documentos em lote: modelo de termo + planilha CSV -> um PDF e um documento por participante.
window.TT = window.TT || {};
TT.V = TT.V || {};
(function (TT) {
  const { h, icone, st, DOC } = TT.u;
  const $ = (s, r = document) => r.querySelector(s);
  const MAX = 200;

  TT.V.lote = async (p, q, el) => {
    TT.titulo("Gerar documentos");
    el.innerHTML = h`<p class="ajuda" role="status" aria-live="polite">Carregando…</p>`.s;
    const todos = await TT.api.modelos.listar();
    const vigentes = todos.filter((m, i) => todos.findIndex((x) => x.nome === m.nome) === i); // listar vem por versão desc
    el.innerHTML = h`<div class="cabeca"><div><h1>Gerar documentos</h1><p class="sub">Um termo por participante, gerado a partir de um modelo e de uma planilha CSV.</p></div></div>
      <form id="form-lote" novalidate>
        <ul class="msgs" id="erros" role="alert" hidden></ul>
        <section class="cartao" aria-labelledby="t-l"><div class="cartao-cab c-cinza">${icone("i-gerar")}<h2 id="t-l">Lote</h2></div><div class="cartao-corpo">
          <div class="campo"><label for="l-titulo">Treinamento / título do lote</label><input id="l-titulo" name="titulo" autocomplete="off" required maxlength="160"></div>
          <div class="campo"><label for="l-modelo">Modelo de termo</label><select id="l-modelo" name="modelo_id" autocomplete="off">${vigentes.map((m) => h`<option value="${m.id}">${m.nome} (v${m.versao})</option>`)}</select>
            ${vigentes.length ? "" : h`<div class="erro">Cadastre um modelo antes em <a href="#/modelos">Modelos de termo</a>.</div>`}</div>
          <div class="campo"><label for="l-csv">Planilha (.csv)</label><input id="l-csv" name="planilha" aria-describedby="ajuda-csv" type="file" accept=".csv">
            <div class="ajuda" id="ajuda-csv">Colunas obrigatórias: nome, email. Opcional: cpf. As demais colunas viram variáveis do modelo, por exemplo {{turma}}. Se a planilha está em Excel, use Salvar como CSV.</div></div>
          <div class="campo"><label for="l-prazo">Prazo para assinar</label><input id="l-prazo" name="prazo" type="date" autocomplete="off"></div>
          <div class="campo"><label for="l-tags">Tags</label><input id="l-tags" name="tags" autocomplete="off" placeholder="Ex.: NR‑35, Turma A…"></div>
          <label class="check"><input type="checkbox" id="l-enviar" name="enviar" checked> Enviar para assinatura assim que gerar</label>
        </div></section>
        <section class="cartao" id="previa" hidden aria-live="polite"></section>
        <div class="acoes"><button class="btn btn-acao" id="gerar" ${vigentes.length ? "" : "disabled"}>Gerar documentos</button><a class="btn" href="#/">Cancelar</a></div>
      </form>
      <section id="resultado" aria-live="polite"></section>`.s;

    let linhas = [];
    TT.sujo = () => !!($("#l-titulo") && ($("#l-titulo").value.trim() || ($("#l-csv").files || []).length || $("#l-tags").value.trim()));
    const erros = $("#erros");
    const falha = (l) => { erros.hidden = false; erros.innerHTML = l.map((m) => h`<li class="error">${m}</li>`.s).join(""); erros.scrollIntoView({ block: "nearest" }); };
    const checar = () => linhas.flatMap((r, i) => {
      const e = [];
      if (!r.nome) e.push(`Linha ${i + 2}: falta o nome.`);
      if (!TT.u.emailValido(r.email || "")) e.push(`Linha ${i + 2}: e-mail inválido.`);
      if (r.cpf && !TT.u.cpfValido(r.cpf)) e.push(`Linha ${i + 2}: CPF inválido.`);
      return e;
    });

    $("#l-csv").addEventListener("change", async (e) => {
      const f = e.target.files[0], pv = $("#previa");
      linhas = [];
      pv.hidden = true;
      erros.hidden = true;
      if (!f) return;
      linhas = TT.u.csv(await f.text());
      const cols = linhas[0] ? Object.keys(linhas[0]) : [];
      const falta = ["nome", "email"].filter((c) => !cols.includes(c));
      pv.hidden = false;
      if (falta.length || !linhas.length) {
        const why = !linhas.length ? "A planilha está vazia." : "Faltam as colunas: " + falta.join(", ") + ".";
        linhas = [];
        pv.innerHTML = h`<div class="cartao-cab c-rosa">${icone("i-st-expirado")}<h2>Planilha não reconhecida</h2></div><div class="cartao-corpo">${why} Colunas lidas: ${cols.join(", ") || "nenhuma"}.</div>`.s;
        return;
      }
      pv.innerHTML = h`<div class="cartao-cab c-azul">${icone("i-pessoa")}<h2>${linhas.length} participante(s)</h2></div>
        <table><thead><tr>${cols.map((c) => h`<th scope="col">${c}</th>`)}</tr></thead><tbody>${linhas.slice(0, 5).map((r) => h`<tr>${cols.map((c) => h`<td>${r[c]}</td>`)}</tr>`)}</tbody></table>
        ${linhas.length > 5 ? h`<div class="cartao-corpo ajuda">Mostrando 5 de ${linhas.length}.</div>` : ""}`.s;
    });

    $("#form-lote").addEventListener("submit", TT.acao($("#gerar"), async () => {
      erros.hidden = true;
      const titulo = $("#l-titulo").value.trim(), modelo = vigentes.find((m) => m.id === $("#l-modelo").value);
      const e = [];
      if (!titulo) e.push([$("#l-titulo"), "Informe o título do lote."]);
      if (!modelo) e.push([$("#l-modelo"), "Escolha um modelo."]);
      if (!linhas.length) e.push([$("#l-csv"), "Escolha uma planilha CSV válida."]);
      if (linhas.length > MAX) e.push([$("#l-csv"), `Máximo de ${MAX} participantes por lote.`]);
      e.push(...checar().slice(0, 10).map((m) => [$("#l-csv"), m]));
      if (new Set(linhas.map((r) => (r.email || "").toLowerCase())).size !== linhas.length) e.push([$("#l-csv"), "Há e-mails repetidos na planilha."]);
      if (!e.length) {
        const hoje = new Date().toLocaleDateString("pt-BR");
        const faltam = new Set(TT.pdf.preencher(modelo.corpo, { ...linhas[0], treinamento: titulo, data: hoje }).faltando);
        for (const r of linhas) TT.pdf.preencher(modelo.corpo, { ...r, treinamento: titulo, data: hoje }).faltando.forEach((v) => faltam.add(v));
        if (faltam.size) e.push([$("#l-csv"), "O modelo usa variáveis sem coluna (ou vazias) na planilha: " + [...faltam].map((v) => `{{${v}}}`).join(", ")]);
      }
      if (TT.mostrarErros(e, falha)) return;

      const enviar = $("#l-enviar").checked, res = $("#resultado");
      const tags = TT.u.lista($("#l-tags").value), prazo = $("#l-prazo").value;
      TT.sujo = null; // a partir daqui o lote está sendo gravado
      const lote_id = await TT.api.lotes.criar({ modelo_id: modelo.id, titulo });
      const saida = [];
      const pintar = (n) => {
        res.innerHTML = h`<section class="cartao cartao-largo" aria-label="Resultado do lote"><div class="cartao-cab c-azul">${icone("i-gerar")}<h2>${n < linhas.length ? `Gerando ${n}/${linhas.length}…` : "Lote gerado"}</h2></div>
          <table><thead><tr><th scope="col">Participante</th><th scope="col">Documento</th><th scope="col">Situação</th>${enviar ? h`<th scope="col">Link de assinatura</th>` : ""}</tr></thead><tbody>
          ${saida.map((s) => h`<tr><td>${s.nome}<br><span class="ajuda">${s.email}</span></td><td>${s.id ? h`<a href="#/documento/${s.id}" aria-label="Abrir documento de ${s.nome}">Abrir</a>` : "-"}</td>
            <td>${s.erro ? h`<span class="st st-expirado">${icone("i-st-expirado")}${s.erro}</span>` : st(DOC, s.status)}</td>
            ${enviar ? h`<td>${s.link ? h`<span class="link-copiar"><input readonly name="link" autocomplete="off" spellcheck="false" value="${s.link}" aria-label="Link de assinatura de ${s.nome}" onfocus="this.select()"><button type="button" class="btn btn-peq" data-copiar="${s.link}" aria-label="Copiar link de ${s.nome}">Copiar</button></span>` : "-"}</td>` : ""}</tr>`)}</tbody></table>
          ${enviar && n === linhas.length ? h`<div class="cartao-corpo ajuda">Os links aparecem só agora. Os convites também saem por e-mail, em instantes.</div>` : ""}</section>`.s;
      };
      for (const [i, r] of linhas.entries()) {
        const s = { nome: r.nome, email: r.email.toLowerCase(), status: "rascunho" };
        saida.push(s);
        try {
          const dados = { ...r, treinamento: titulo, data: new Date().toLocaleDateString("pt-BR") };
          const texto = TT.pdf.preencher(modelo.corpo, dados).texto;
          const bytes = await TT.pdf.texto(`${modelo.nome} - ${titulo}`, texto);
          const arquivo = new File([bytes], `${r.nome}.pdf`, { type: "application/pdf" });
          s.id = await TT.api.docs.criar({ titulo: `${titulo} - ${r.nome}`, arquivo, ordem: "paralela", prazo, tags, enviar_para: [], modelo_id: modelo.id, lote_id,
            sigs: [{ nome: r.nome, cpf: (r.cpf || "").replace(/\D/g, ""), email: s.email }] });
          if (enviar) {
            const out = await TT.api.fn("enviar", { acao: "enviar", documento_id: s.id });
            s.status = "pendente";
            s.link = out.links && out.links[0] && out.links[0].link;
          }
        } catch (err) { s.erro = TT.erroAmigavel(err, { servidor: true }); }
        pintar(i + 1);
      }
      TT.msg(`Lote concluído: ${saida.filter((s) => !s.erro).length} de ${linhas.length} documentos gerados.`, saida.some((s) => s.erro) ? "error" : "success");
    }, (m) => falha([m])));

  };
})(window.TT);
