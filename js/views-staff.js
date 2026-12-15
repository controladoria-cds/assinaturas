// Telas da equipe: lista, novo, detalhe, posicionar, modelos, auditoria, validar.
window.TT = window.TT || {};
TT.V = TT.V || {};
(function (TT) {
  const { h, icone, st, DOC, SIG, dd, dh, rotuloEvento } = TT.u;
  const api = () => TT.api;
  const $ = (s, r = document) => r.querySelector(s);
  const mostrar = (el, html) => { el.innerHTML = html.s; };
  const NSIG = 6;

  TT.titulo = (t) => { document.title = t + " · Assinaturas"; const b = document.getElementById("barra-titulo"); if (b) b.textContent = t; };
  const cartao = (id, cor, ic, titulo, corpo) => h`<section class="cartao" aria-labelledby="${id}"><div class="cartao-cab ${cor}">${icone(ic)}<h2 id="${id}">${titulo}</h2></div><div class="cartao-corpo">${corpo}</div></section>`;

  // ---------- lista ----------
  const ABAS = [["pendentes", "Pendentes", ["rascunho", "pendente"]], ["concluidos", "Concluídos", ["concluido"]], ["recusados", "Recusados", ["recusado"]], ["outros", "Cancelados/Expirados", ["cancelado", "expirado"]]];
  TT.V.lista = async (p, q, el) => {
    TT.titulo("Documentos");
    mostrar(el, h`<p class="ajuda" role="status" aria-live="polite">Carregando…</p>`);
    const docs = await api().docs.listar();
    const aba = ABAS.some((a) => a[0] === q.get("e")) ? q.get("e") : "pendentes";
    const busca = (q.get("q") || "").trim().toLowerCase();
    const tag = q.get("tag") || "";
    const href = (o) => { const n = new URLSearchParams({ e: aba, ...(busca && { q: q.get("q") }), ...(tag && { tag }), ...o }); [...n].forEach(([k, v]) => !v && n.delete(k)); return "#/?" + n; };
    const nAba = (a) => docs.filter((d) => a[2].includes(d.status)).length;
    const atual = ABAS.find((a) => a[0] === aba);
    const vis = docs.filter((d) => atual[2].includes(d.status) && (!tag || (d.tags || []).includes(tag)) &&
      (!busca || d.titulo.toLowerCase().includes(busca) || (d.tags || []).some((t) => t.toLowerCase().includes(busca))));
    const linhas = vis.map((d) => {
      const tot = d.signatarios.length, ok = d.signatarios.filter((s) => s.estado === "assinado").length;
      return h`<li class="doc">
        <div><a class="doc-titulo" href="#/documento/${d.id}" aria-label="Abrir documento ${d.titulo}">${d.titulo}</a>
          <p class="doc-meta">${(d.tags || []).map((t) => h`<a class="tag" href="${href({ tag: t })}">${t}</a>`)}</p></div>
        <div class="doc-data"><span class="rotulo">Prazo</span>${dd(d.prazo)}</div>
        <div>${st(DOC, d.status)}</div>
        <div class="prog"><span>${ok}/${tot} assinados</span><i><b style="width:${tot ? Math.round((ok / tot) * 100) : 0}%"></b></i></div></li>`;
    });
    mostrar(el, h`<div class="cabeca"><h1>Documentos</h1>${soLe() ? "" : h`<span class="acoes"><a class="btn" href="#/lote">Gerar documentos</a><a class="btn btn-acao" href="#/novo">Novo documento</a></span>`}</div>
      <nav class="abas" aria-label="Filtrar por estado">${ABAS.map((a) => h`<a href="${href({ e: a[0] })}" ${a[0] === aba ? h`aria-current="page"` : ""}>${a[1]} <span class="abas-n">${nAba(a)}</span></a>`)}</nav>
      <form class="busca" role="search" id="busca">
        <div class="busca-campo"><label class="so-leitor" for="q">Buscar</label>${icone("i-busca")}<input id="q" name="q" autocomplete="off" spellcheck="false" value="${q.get("q") || ""}" placeholder="Pesquisar por título ou tag…"></div>
        ${tag ? h`<span class="tag">${tag} <a href="${href({ tag: "" })}">limpar</a></span>` : ""}
        <button type="submit" class="btn">Buscar</button></form>
      ${vis.length ? h`<ul class="docs">${linhas}</ul>` : busca || tag ? h`<div class="vazio">Nenhum documento neste filtro. <a href="${href({ q: "", tag: "" })}">Limpar filtros</a></div>`
        : docs.length ? h`<div class="vazio">Nenhum documento nesta aba.</div>`
        : h`<div class="vazio">Nenhum documento ainda. ${soLe() ? "" : h`<a class="btn btn-acao" href="#/novo">Novo documento</a>`}</div>`}`);
    $("#busca").addEventListener("submit", (e) => { e.preventDefault(); location.hash = href({ q: $("#q").value.trim() }); });
    // Aviso de fila parada: sem isso, "o link nao chegou" so aparece quando o signatario reclama.
    api().agente.filaStatus().then(({ paradas, erros }) => {
      const cab = $(".cabeca");
      if (!cab || !(paradas || erros)) return;
      const txt = [paradas ? `${paradas} e-mail${paradas > 1 ? "s" : ""} na fila há mais de 10 minutos` : "", erros ? `${erros} com erro nas últimas 24 horas` : ""].filter(Boolean).join("; ");
      cab.insertAdjacentHTML("afterend", h`<div class="faixa-res faixa-aviso" role="status">${icone("i-st-expirado")}<span>${txt}. Confira se o navegador com a extensão está aberto e o Outlook na web logado. <a href="#/agente">Agente de e-mail</a></span></div>`.s);
    }).catch(() => {});
  };

  // ---------- campos de signatários + posicionador (novo e posicionar) ----------
  const linhaSig = (i, g = {}, so_posicao = false) => so_posicao
    ? h`<div class="linha-sig" hidden><input type="hidden" name="nome" value="${g.nome || ""}"><input type="hidden" name="email" value="${g.email || ""}"><input type="hidden" name="pagina" value=""><input type="hidden" name="x" value=""><input type="hidden" name="y" value=""></div>`
    : h`<div class="linha-sig">
        <input name="nome" autocomplete="off" placeholder="Ex.: Maria Souza…" aria-label="Nome ${i + 1}">
        <input name="cpf" autocomplete="off" placeholder="Ex.: 000.000.000-00…" inputmode="numeric" aria-label="CPF ${i + 1}">
        <input name="email" type="email" autocomplete="off" inputmode="email" spellcheck="false" placeholder="Ex.: maria@empresa.com.br…" aria-label="E-mail ${i + 1}">
        <input type="hidden" name="pagina"><input type="hidden" name="x"><input type="hidden" name="y"></div>`;
  const cartaoPosicionar = (ajudaExtra = "") => {
    const base = new URL(".", document.baseURI).href;
    return h`<fieldset class="cartao posicionar" id="posicionar" data-modulo-pdf="${base}vendor/pdfjs/pdf.min.mjs" data-worker-pdf="${base}vendor/pdfjs/pdf.worker.min.mjs">
      <legend class="cartao-cab c-cinza">${icone("i-alvo")}Posicionar assinatura</legend>
      <div class="cartao-corpo"><div class="ajuda">${ajudaExtra}Sem posição, o sistema usa o local padrão. Escolha o signatário, clique na página para colocar a caixa e arraste ou use as setas (Shift = passo maior).</div>
      <div class="pos-chips" id="pos-chips" role="group" aria-label="Signatário ativo"></div>
      <p class="pos-estado" id="pos-estado" role="status">Escolha o arquivo PDF para posicionar as assinaturas.</p>
      <div class="pos-paginas" id="pos-paginas" tabindex="-1"></div></div></fieldset>`;
  };
  // Lê as caixas colocadas e converte para pontos PDF (x, y do topo-esquerda da caixa).
  const lerPosicoes = () => {
    const pags = ($("#posicionar") && $("#posicionar")._pags && $("#posicionar")._pags()) || [];
    return [...document.querySelectorAll(".linha-sig")].map((l) => {
      const pagina = parseInt($('[name="pagina"]', l).value, 10), fx = parseFloat($('[name="x"]', l).value), fy = parseFloat($('[name="y"]', l).value);
      const pg = pags[pagina - 1];
      if (!pg || !Number.isFinite(fx) || !Number.isFinite(fy)) return {};
      const e = Math.min(Math.max(parseFloat($('[name="escala"]', l)?.value) || 1, 0.5), 2);
      return { pagina, ...TT.u.paraPontos(pg, fx, fy), w: +(TT.u.BOX_W * e).toFixed(1), h: +(TT.u.BOX_H * e).toFixed(1) };
    });
  };

  // ---------- novo ----------
  TT.V.novo = async (p, q, el) => {
    TT.titulo("Novo documento");
    mostrar(el, h`<div class="cabeca"><h1>Novo documento</h1></div>
      <form id="form-novo" novalidate>
        <ul class="msgs" id="erros" role="alert" hidden></ul>
        <section class="cartao" aria-labelledby="t-doc"><div class="cartao-cab c-cinza">${icone("i-doc")}<h2 id="t-doc">Documento</h2></div>
          <div class="cartao-corpo">
            <div class="campo"><label for="id_titulo">Título</label><input id="id_titulo" name="titulo" autocomplete="off" required maxlength="200"></div>
            <div class="campo"><label for="id_arquivo">Arquivo PDF</label><input id="id_arquivo" name="arquivo" type="file" accept=".pdf" aria-describedby="ajuda-arquivo" required><div class="ajuda" id="ajuda-arquivo">Escolha o arquivo ou arraste o PDF para esta área. Máximo de 20&nbsp;MB.</div></div>
            <div class="campo"><label for="id_ordem">Ordem de assinatura</label><select id="id_ordem" name="ordem" autocomplete="off"><option value="sequencial">Em sequência (um de cada vez)</option><option value="paralela">Em paralelo (todos juntos)</option></select></div>
            <div class="campo"><label for="id_prazo">Prazo</label><input id="id_prazo" name="prazo" type="date" autocomplete="off"></div>
            <div class="campo"><label for="id_tags">Tags</label><input id="id_tags" name="tags" autocomplete="off" aria-describedby="ajuda-tags" placeholder="Ex.: NR‑35, Turma A…"><div class="ajuda" id="ajuda-tags">Separe por vírgula.</div></div>
            <div class="campo"><label for="id_enviar">Enviar cópia assinada para</label><input id="id_enviar" name="enviar_para" autocomplete="off" aria-describedby="ajuda-enviar" inputmode="email" spellcheck="false" placeholder="rh@empresa.com, gestor@empresa.com"><div class="ajuda" id="ajuda-enviar">E-mails que recebem o PDF final. Opcional.</div></div>
          </div></section>
        <fieldset class="cartao"><legend class="cartao-cab">${icone("i-pessoa")}Signatários (na ordem de assinatura)</legend>
          <div class="cartao-corpo"><div class="ajuda">CPF é opcional. Linhas vazias são ignoradas.</div><div class="linha-cab" aria-hidden="true"><span>Nome</span><span>CPF</span><span>E-mail</span></div>${Array.from({ length: NSIG }, (_, i) => linhaSig(i))}</div></fieldset>
        ${cartaoPosicionar()}
        <div class="acoes"><button class="btn btn-acao" id="criar">Criar documento</button><a class="btn" href="#/">Cancelar</a></div>
      </form>`);
    TT.posicionar();
    // Arrastar e soltar: alternativa ao seletor de arquivos do sistema (que pode demorar para abrir).
    const entrada = $("#id_arquivo"), zona = entrada.closest(".campo"), info = $("#ajuda-arquivo"), dica = info.textContent;
    zona.classList.add("solta");
    ["dragenter", "dragover"].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add("arrastando"); }));
    ["dragleave", "drop"].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove("arrastando")));
    zona.addEventListener("drop", (e) => {
      e.preventDefault();
      const f = [...e.dataTransfer.files].find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
      if (!f) { TT.limparErros(zona); TT.campoErro(entrada, "Solte um arquivo PDF."); return; }
      const dt = new DataTransfer();
      dt.items.add(f);
      entrada.files = dt.files;
      entrada.dispatchEvent(new Event("change", { bubbles: true }));
    });
    entrada.addEventListener("change", () => { const f = entrada.files[0]; info.textContent = f ? `Selecionado: ${f.name} (${(f.size / 1048576).toFixed(1)}\u00a0MB).` : dica; });
    TT.sujo = () => !!($("#id_titulo") && ($("#id_titulo").value.trim() || ($("#id_arquivo").files || []).length || $("#id_tags").value.trim() || $("#id_enviar").value.trim() ||
      [...document.querySelectorAll(".linha-sig [name=nome], .linha-sig [name=email], .linha-sig [name=cpf]")].some((i) => i.value.trim())));
    const erros = $("#erros");
    const falha = (lista) => { erros.hidden = false; erros.innerHTML = lista.map((m) => h`<li class="error">${m}</li>`.s).join(""); erros.scrollIntoView({ block: "nearest" }); };
    $("#form-novo").addEventListener("submit", TT.acao($("#criar"), async () => {
      erros.hidden = true;
      const titulo = $("#id_titulo").value.trim(), arquivo = $("#id_arquivo").files[0];
      const pos = lerPosicoes();
      const sigs = [...document.querySelectorAll(".linha-sig")].map((l, i) => ({
        nome: $('[name="nome"]', l).value.trim(), cpf: $('[name="cpf"]', l).value.replace(/\D/g, ""), email: $('[name="email"]', l).value.trim().toLowerCase(), ...pos[i], n: i + 1,
      })).filter((g) => g.nome || g.email || g.cpf);
      const enviar_para = TT.u.lista($("#id_enviar").value);
      const E = [], linhasEl = [...document.querySelectorAll(".linha-sig")], campo = (g, n) => linhasEl[g.n - 1].querySelector(`[name="${n}"]`);
      if (!titulo) E.push([$("#id_titulo"), "Informe o título."]);
      if (!arquivo) E.push([$("#id_arquivo"), "Escolha o arquivo PDF."]);
      else if (arquivo.type !== "application/pdf" && !/\.pdf$/i.test(arquivo.name)) E.push([$("#id_arquivo"), "O arquivo precisa ser PDF."]);
      else if (arquivo.size > 20 * 1024 * 1024) E.push([$("#id_arquivo"), "O PDF passa de 20 MB."]);
      if (!sigs.length) E.push([linhasEl[0].querySelector('[name="nome"]'), "Informe ao menos um signatário."]);
      sigs.forEach((g) => {
        if (!g.nome) E.push([campo(g, "nome"), `Signatário ${g.n}: falta o nome.`]);
        if (!TT.u.emailValido(g.email)) E.push([campo(g, "email"), `Signatário ${g.n}: e-mail inválido.`]);
        if (g.cpf && !TT.u.cpfValido(g.cpf)) E.push([campo(g, "cpf"), `Signatário ${g.n}: CPF inválido.`]);
      });
      sigs.forEach((g, i) => { if (g.email && sigs.findIndex((x) => x.email === g.email) !== i) E.push([campo(g, "email"), `Signatário ${g.n}: e-mail repetido.`]); });
      enviar_para.filter((m) => !TT.u.emailValido(m)).forEach((m) => E.push([$("#id_enviar"), `E-mail de cópia inválido: ${m}`]));
      if (TT.mostrarErros(E, falha)) return;
      const id = await api().docs.criar({ titulo, arquivo, ordem: $("#id_ordem").value, prazo: $("#id_prazo").value, tags: TT.u.lista($("#id_tags").value), enviar_para, sigs });
      TT.sujo = null;
      TT.msg("Documento criado como rascunho. Revise e envie para assinatura.");
      location.hash = "#/documento/" + id;
    }, (m) => falha([m])));
  };

  // ---------- detalhe ----------
  const copiavel = (txt, quem) => h`<span class="link-copiar"><input readonly name="link" autocomplete="off" spellcheck="false" value="${txt}" aria-label="Link de assinatura de ${quem}" onfocus="this.select()"><button type="button" class="btn btn-peq" data-copiar="${txt}" aria-label="Copiar link de ${quem}">Copiar</button></span>`;
  const soLe = () => { const u = api().usuario() || {}; return !!(u.consulta || u.portaria); }; // Consulta e Portaria so leem
  TT.V.detalhe = async (p, q, el, links) => {
    const id = p[0];
    mostrar(el, h`<p class="ajuda" role="status" aria-live="polite">Carregando…</p>`);
    const { doc: d, sigs, eventos } = await api().docs.obter(id);
    TT.titulo(d.titulo);
    const nome = (sid) => (sigs.find((s) => s.id === sid) || {}).nome || "";
    const aba = ABAS.find((a) => a[2].includes(d.status))[0];
    const eu = api().usuario() || {}, pode = !eu.consulta && !eu.portaria && (eu.admin || !d.dono || d.dono === eu.id); // Consulta e documentos de outros donos: so leitura
    const motivo = (eventos.find((e) => e.evento === "recusado") || { detalhe: {} }).detalhe.motivo;
    mostrar(el, h`<div class="cabeca"><h1>${d.titulo}</h1>${st(DOC, d.status)}</div>
      <p class="ajuda doc-resumo">${d.prazo ? "Prazo: " + dd(d.prazo) + ". " : ""}${d.ordem === "sequencial" ? "Assinatura em ordem." : "Assinatura em paralelo."}
        ${(d.tags || []).map((t) => h`<a class="tag" href="#/?e=${aba}&tag=${encodeURIComponent(t)}">${t}</a>`)}</p>
      ${motivo ? h`<p class="ajuda doc-resumo">Motivo da recusa: ${motivo}</p>` : ""}
      <div class="acoes acoes-mais" style="margin-bottom:16px">
        ${pode && d.status === "rascunho" ? h`<button class="btn btn-acao" id="enviar">Enviar para assinatura</button>` : ""}
        ${pode && d.status === "pendente" ? h`<button class="btn btn-acao" id="lembrar">Enviar lembretes</button>` : ""}
        ${d.pdf_final_path ? h`<button class="btn btn-acao" id="pdf-final">Baixar PDF assinado</button>` : pode && d.status === "concluido" ? h`<button class="btn btn-acao" id="refinalizar">Gerar PDF final</button>` : ""}
        <details class="pop"><summary class="btn">Mais ações</summary><div class="pop-lista">
          <button class="pop-item" id="ver-pdf">Ver PDF original</button>
          ${pode && d.status === "rascunho" ? h`<a class="pop-item" href="#/posicionar/${d.id}">Posicionar assinaturas</a>` : ""}
          ${pode && ["rascunho", "pendente"].includes(d.status) ? h`<button class="pop-item" id="editar">Editar assinantes</button><button class="pop-item" id="cancelar" style="color:var(--erro)">Cancelar documento</button>` : ""}
        </div></details>
      </div>
      ${links ? h`<section class="cartao cartao-largo" aria-labelledby="t-links"><div class="cartao-cab">${icone("i-alvo")}<h2 id="t-links">Links de assinatura</h2></div>
        <div class="cartao-corpo"><p>Estes links aparecem só agora (o sistema guarda apenas o hash). Os convites também saem por e-mail, em instantes.</p>
        <ul class="links">${links.map((l) => h`<li><strong>${l.nome || nome(l.signatario_id)}</strong>${copiavel(l.link || TT.u.linkAssinar(l.token), l.nome || nome(l.signatario_id))}</li>`)}</ul></div></section>` : ""}
      <div id="editor-sig" hidden></div>
      <section class="cartao cartao-largo" aria-labelledby="t-sig"><div class="cartao-cab">${icone("i-pessoa")}<h2 id="t-sig">Signatários</h2></div>
        <table><thead><tr><th scope="col">#</th><th scope="col">Signatário</th><th scope="col" class="col-sec">CPF</th><th scope="col" class="col-sec">Posição</th><th scope="col">Status</th><th scope="col">Ações</th></tr></thead><tbody>
        ${sigs.map((s) => h`<tr><td>${s.ordem}</td><td>${s.nome}<br><span class="ajuda">${s.email}</span></td><td class="col-sec">${s.cpf || "-"}</td>
          <td class="col-sec">${s.pagina ? "Pág. " + s.pagina : "Padrão"}</td><td>${st(SIG, s.estado)}</td><td>${pode && d.status === "pendente" && s.estado === "liberado" ? h`<button class="link-btn" data-reenviar="${s.id}" aria-label="Reenviar o convite para ${s.nome}">Reenviar</button>` : ""}</td></tr>`)}</tbody></table></section>
      <section class="cartao cartao-largo" aria-labelledby="t-ver"><div class="cartao-cab">${icone("i-validar")}<h2 id="t-ver">Verificação</h2></div>
        <div class="cartao-corpo"><div class="grade" style="grid-template-columns:1fr 1fr"><div><span class="rotulo">Código</span><span class="valor">${d.codigo_verificacao || "-"}</span></div>
        <div><span class="rotulo">Página pública</span><span class="valor"><a href="#/verificar/${d.codigo_verificacao}">Abrir</a></span></div></div>
        <p class="ajuda">SHA‑256 do PDF:</p><p class="mono" translate="no">${d.hash_sha256 || "-"}</p></div></section>
      <section class="cartao cartao-largo" aria-labelledby="t-ev"><div class="cartao-cab">${icone("i-auditoria")}<h2 id="t-ev">Eventos</h2></div>
        ${eventos.length ? h`<table><thead><tr><th scope="col">Data</th><th scope="col">Operação</th><th scope="col">Usuário</th></tr></thead><tbody>
        ${eventos.map((e) => h`<tr><td>${dh(e.criado_em)}</td><td>${rotuloEvento(e.evento)}</td><td>${e.ator}</td></tr>`)}</tbody></table>` : h`<div class="cartao-corpo">Nenhum evento ainda.</div>`}</section>`);

    const abrir = async (path, nomeArq) => { const b = await api().docs.baixar(path); window.open(URL.createObjectURL(b), "_blank") || TT.u.baixar(b, nomeArq); };
    const liga = (sel, fn) => { const b = $(sel); if (b) b.addEventListener("click", TT.acao(b, fn)); };
    liga("#ver-pdf", () => abrir(d.arquivo_path, d.titulo + ".pdf"));
    liga("#pdf-final", () => abrir(d.pdf_final_path, d.titulo + " (assinado).pdf"));
    liga("#enviar", async () => {
      if (!sigs.length) return TT.msg("Inclua ao menos um signatário.", "error");
      if (!(await TT.dialogo({ titulo: "Enviar para assinatura?", texto: "Depois do envio as posições não mudam mais.", confirmar: "Enviar para assinatura" }))) return;
      const r = await api().fn("enviar", { acao: "enviar", documento_id: d.id });
      TT.msg("Enviado. Copie os links abaixo se precisar mandar por outro canal.");
      TT.V.detalhe(p, q, el, r.links || []);
    });
    liga("#refinalizar", async () => { await api().fn("enviar", { acao: "refinalizar", documento_id: d.id }); TT.msg("PDF final gerado."); TT.V.detalhe(p, q, el); });
    liga("#lembrar", async () => { await api().fn("enviar", { acao: "lembrar", documento_id: d.id }); TT.msg("Lembretes enviados. Chegam em instantes."); });
    document.querySelectorAll("[data-reenviar]").forEach((b) => b.addEventListener("click", TT.acao(b, async () => {
      await api().fn("enviar", { acao: "reenviar", documento_id: d.id, signatario_id: b.dataset.reenviar });
      TT.msg("Convite reenviado. Chega em instantes pelo Outlook.");
    })));
    liga("#editar", async () => {
      const editaveis = sigs.filter((s) => !["assinado", "recusado"].includes(s.estado));
      if (!editaveis.length) return TT.msg("Todos já assinaram ou recusaram: não há o que editar.", "error");
      const area = $("#editor-sig");
      area.hidden = false;
      area.innerHTML = h`<section class="cartao cartao-largo" aria-labelledby="t-edit"><div class="cartao-cab">${icone("i-pessoa")}<h2 id="t-edit">Editar assinantes</h2></div>
        <div class="cartao-corpo"><ul class="msgs" id="ed-msgs" role="alert" hidden></ul>
        ${editaveis.map((s) => h`<div class="grade" data-id="${s.id}" style="grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:12px">
          <div class="campo"><label>Nome ${s.ordem}<input name="nome" value="${s.nome}" autocomplete="off"></label></div>
          <div class="campo"><label>E-mail ${s.ordem}<input name="email" type="email" value="${s.email}" autocomplete="off" inputmode="email" spellcheck="false"></label></div>
          <div class="campo"><label>CPF (opcional)<input name="cpf" value="${TT.u.mascaraCpf(s.cpf)}" autocomplete="off" inputmode="numeric"></label></div></div>`)}
        ${d.status === "pendente" ? h`<p class="ajuda">Se você mudar o e-mail de quem já foi convidado, o convite é reenviado ao novo e-mail.</p>` : ""}
        <div class="acoes"><button type="button" class="btn btn-acao" id="salvar-sig">Salvar</button><button type="button" class="btn" id="fechar-sig">Fechar</button></div></div></section>`.s;
      const erros = (l) => { const u = $("#ed-msgs"); u.hidden = false; u.innerHTML = h`${l.map((m) => h`<li class="error">${m}</li>`)}`.s; };
      $("#fechar-sig").addEventListener("click", () => { area.hidden = true; area.innerHTML = ""; });
      const salvar = $("#salvar-sig");
      salvar.addEventListener("click", TT.acao(salvar, async () => {
        const linhas = [...area.querySelectorAll("[data-id]")].map((l) => ({
          id: l.dataset.id, nome: $('[name="nome"]', l).value.trim(), email: $('[name="email"]', l).value.trim().toLowerCase(), cpf: $('[name="cpf"]', l).value.replace(/\D/g, ""),
        }));
        const E = [], fixos = sigs.filter((s) => !editaveis.includes(s)).map((s) => s.email.toLowerCase());
        linhas.forEach((g, i) => {
          if (!g.nome) E.push(`Assinante ${i + 1}: falta o nome.`);
          if (!TT.u.emailValido(g.email)) E.push(`Assinante ${i + 1}: e-mail inválido.`);
          if (g.cpf && !TT.u.cpfValido(g.cpf)) E.push(`Assinante ${i + 1}: CPF inválido.`);
          if (linhas.findIndex((x) => x.email === g.email) !== i || fixos.includes(g.email)) E.push(`Assinante ${i + 1}: e-mail repetido.`);
        });
        if (E.length) return erros(E);
        let reenviados = 0, mudados = 0;
        for (const g of linhas) {
          const o = editaveis.find((s) => s.id === g.id);
          if (g.nome === o.nome && g.email === o.email.toLowerCase() && g.cpf === (o.cpf || "")) continue;
          const r = await api().fn("enviar", { acao: "editar_signatario", documento_id: d.id, signatario_id: g.id, nome: g.nome, email: g.email, cpf: g.cpf });
          mudados++; if (r.reenviado) reenviados++;
        }
        TT.msg(!mudados ? "Nada mudou." : reenviados ? `Assinantes atualizados. ${reenviados} convite(s) reenviado(s) ao novo e-mail.` : "Assinantes atualizados.");
        TT.V.detalhe(p, q, el);
      }, (m, e) => erros([TT.erroAmigavel(e, { servidor: true })])));
    });
    liga("#cancelar", async () => {
      const m = await TT.dialogo({ titulo: "Cancelar este documento?", texto: "Os links deixam de funcionar para todos os signatários.", rotulo: "Motivo do cancelamento", confirmar: "Cancelar documento", cancelar: "Voltar", perigo: true });
      if (!m) return;
      await api().fn("enviar", { acao: "cancelar", documento_id: d.id, motivo: m.trim() });
      TT.msg("Documento cancelado.");
      TT.V.detalhe(p, q, el);
    });
  };

  // ---------- posicionar (documento existente em rascunho) ----------
  TT.V.posicionar = async (p, q, el) => {
    mostrar(el, h`<p class="ajuda" role="status" aria-live="polite">Carregando…</p>`);
    const { doc: d, sigs } = await api().docs.obter(p[0]);
    TT.titulo("Posicionar assinaturas");
    if (d.status !== "rascunho") {
      mostrar(el, h`<div class="cabeca"><h1>Posicionar assinaturas</h1></div><div class="vazio">Só é possível mudar posições antes do envio. <a href="#/documento/${d.id}">Voltar ao documento</a>.</div>`);
      return;
    }
    mostrar(el, h`<div class="cabeca"><h1>Posicionar assinaturas</h1><span class="ajuda">${d.titulo}</span></div>
      <form id="form-pos"><ul class="msgs" id="erros" role="alert" hidden></ul>
      <input type="file" id="id_arquivo" hidden>
      ${sigs.map((s, i) => linhaSig(i, s, true))}
      ${cartaoPosicionar()}
      <div class="acoes"><button class="btn btn-acao" id="salvar">Salvar posições</button><a class="btn" href="#/documento/${d.id}">Voltar</a></div></form>`);
    const blob = await api().docs.baixar(d.arquivo_path);
    const dt = new DataTransfer();
    dt.items.add(new File([blob], d.titulo + ".pdf", { type: "application/pdf" }));
    $("#id_arquivo").files = dt.files;
    TT.posicionar((pags, linhas) => linhas.forEach((l, i) => { // posições salvas (pontos) -> fração da página
      const s = sigs[i], pg = pags[(s.pagina || 0) - 1];
      if (!pg || s.x == null || s.y == null) return;
      const f = TT.u.paraFracao(pg, +s.x, +s.y);
      l.pagina.value = s.pagina; l.x.value = f.x.toFixed(4); l.y.value = f.y.toFixed(4);
      if (s.w) l.escala.value = (s.w / TT.u.BOX_W).toFixed(2);
    }));
    $("#form-pos").addEventListener("submit", TT.acao($("#salvar"), async () => {
      const pos = lerPosicoes();
      await api().docs.salvarPosicoes(d.id, sigs.map((s, i) => ({ id: s.id, pagina: pos[i].pagina ?? null, x: pos[i].x ?? null, y: pos[i].y ?? null, w: pos[i].w, h: pos[i].h })));
      TT.msg("Posições salvas.");
      location.hash = "#/documento/" + d.id;
    }));
  };

  // ---------- modelos ----------
  TT.V.modelos = async (p, q, el) => {
    TT.titulo("Modelos de termo");
    mostrar(el, h`<p class="ajuda" role="status" aria-live="polite">Carregando…</p>`);
    const ms = await api().modelos.listar();
    const nomes = [...new Set(ms.map((m) => m.nome))];
    mostrar(el, h`<div class="cabeca"><div><h1>Modelos de termo</h1><p class="sub">Alterar um modelo cria uma versão nova; as antigas ficam guardadas e não mudam.</p></div></div>
      <section class="cartao cartao-largo" aria-label="Modelos"><table><thead><tr><th scope="col">Modelo</th><th scope="col">Versão</th><th scope="col" class="col-sec">Criado em</th><th scope="col">Estado</th><th scope="col"><span class="so-leitor">Ações</span></th></tr></thead><tbody>
      ${ms.length ? ms.map((m) => { const atual = ms.find((x) => x.nome === m.nome).id === m.id; return h`<tr><td>${m.nome}</td><td class="num">v${m.versao}</td><td class="col-sec">${dh(m.criado_em)}</td>
        <td>${atual ? h`<span class="st st-assinado">${icone("i-st-assinado")}Vigente</span>` : h`<span class="st st-cancelado">${icone("i-st-cancelado")}Anterior</span>`}</td>
        <td><button class="link-btn" data-prev="${m.id}" aria-label="Ver texto de ${m.nome} v${m.versao}">Ver texto</button> <button class="link-btn" data-base="${m.id}" aria-label="Usar ${m.nome} v${m.versao} como base">Usar como base</button></td></tr>`; }) : h`<tr><td colspan="5" class="vazio">Nenhum modelo ainda.</td></tr>`}</tbody></table></section>
      <section class="cartao" aria-labelledby="t-novo"><div class="cartao-cab c-cinza">${icone("i-modelo")}<h2 id="t-novo">Novo modelo ou nova versão</h2></div><div class="cartao-corpo">
        <form id="form-mod" class="folha-form" style="border:0;padding:0;margin:0;max-width:none">
        <div class="campo"><label for="m-nome">Nome</label><input id="m-nome" name="nome" autocomplete="off" list="m-nomes" required maxlength="120"><datalist id="m-nomes">${nomes.map((n) => h`<option value="${n}">`)}</datalist>
          <div class="ajuda" id="m-aviso">Nome novo cria o modelo; nome existente cria a próxima versão.</div></div>
        <div class="campo"><label for="m-corpo">Texto do termo</label><textarea id="m-corpo" name="corpo" autocomplete="off" rows="10" required></textarea>
          <div class="ajuda">Variáveis da planilha entre chaves duplas, por exemplo {{nome}}, {{cpf}}, {{treinamento}}, {{data}}.</div></div>
        <div class="acoes"><button class="btn btn-acao" id="m-salvar">Salvar</button></div></form></div></section>
      <section class="cartao" id="m-previa" aria-label="Texto do modelo" hidden></section>`);
    $("#m-nome").addEventListener("input", (e) => {
      const v = Math.max(0, ...ms.filter((m) => m.nome === e.target.value.trim()).map((m) => m.versao));
      $("#m-aviso").textContent = v ? `Vai criar a versão v${v + 1} de “${e.target.value.trim()}”.` : "Nome novo cria o modelo; nome existente cria a próxima versão.";
    });
    el.onclick = (e) => {
      const b = e.target.closest("[data-prev],[data-base]");
      if (!b) return;
      const m = ms.find((x) => x.id === (b.dataset.prev || b.dataset.base));
      if (b.dataset.base) { $("#m-nome").value = m.nome; $("#m-corpo").value = m.corpo; $("#m-nome").dispatchEvent(new Event("input")); $("#m-corpo").focus(); return; }
      const v = $("#m-previa");
      v.hidden = false;
      v.innerHTML = h`<div class="cartao-cab">${icone("i-modelo")}<h2>${m.nome} v${m.versao}</h2></div><div class="cartao-corpo"><div class="termo" style="white-space:pre-wrap">${m.corpo}</div></div>`.s;
      v.scrollIntoView({ block: "nearest" });
    };
    $("#form-mod").addEventListener("submit", TT.acao($("#m-salvar"), async () => {
      const nome = $("#m-nome").value.trim(), corpo = $("#m-corpo").value.trim();
      if (TT.mostrarErros([...(nome ? [] : [[$("#m-nome"), "Informe o nome."]]), ...(corpo ? [] : [[$("#m-corpo"), "Informe o texto do termo."]])], (l) => TT.msg(l.join(" "), "error"))) return;
      const v = await api().modelos.criar({ nome, corpo });
      TT.msg(`Modelo “${nome}” salvo como v${v}.`);
      TT.V.modelos(p, q, el);
    }));
  };

  // ---------- auditoria ----------
  TT.V.auditoria = async (p, q, el) => {
    TT.titulo("Auditoria");
    mostrar(el, h`<p class="ajuda" role="status" aria-live="polite">Carregando…</p>`);
    const ev = q.get("evento") || "";
    const todos = ev ? await api().auditoria.listar("") : null;
    const logs = await api().auditoria.listar(ev);
    const eventos = [...new Set((todos || logs).map((l) => l.evento))].sort();
    mostrar(el, h`<div class="cabeca"><div><h1>Auditoria</h1><p class="sub">Somente leitura. Últimos 300 registros.</p></div></div>
      <nav class="filtros" aria-label="Filtrar por evento"><a href="#/auditoria" ${ev ? "" : h`aria-current="page"`}>Todos</a>
      ${eventos.map((e) => h`<a href="#/auditoria?evento=${encodeURIComponent(e)}" title="${e}" ${ev === e ? h`aria-current="page"` : ""}>${rotuloEvento(e)}</a>`)}</nav>
      <table><thead><tr><th scope="col">Quando</th><th scope="col">Ator</th><th scope="col">Evento</th><th scope="col">Documento</th></tr></thead><tbody>
      ${logs.length ? logs.map((l) => h`<tr><td>${dh(l.criado_em)}</td><td>${l.ator}</td><td title="${l.evento}">${rotuloEvento(l.evento)}</td>
        <td>${l.documento_id ? h`<a href="#/documento/${l.documento_id}">${(l.documentos && l.documentos.titulo) || "Abrir"}</a>` : "-"}</td></tr>`) : h`<tr><td colspan="4" class="vazio">Sem registros.</td></tr>`}</tbody></table>`);
  };

  // ---------- validar ----------
  TT.V.validar = async (p, q, el) => {
    TT.titulo("Validar documento");
    mostrar(el, h`<div class="cabeca"><h1>Validar documento</h1></div>
      <section class="cartao" aria-labelledby="t-val"><div class="cartao-cab c-cinza">${icone("i-validar")}<h2 id="t-val">Conferir arquivo</h2></div><div class="cartao-corpo">
        <form class="folha-form" id="form-val" style="border:0;padding:0;margin:0"><div class="campo"><label for="pdf">PDF a conferir</label><input id="pdf" name="pdf" aria-describedby="ajuda-pdf" type="file" accept=".pdf" required>
        <div class="ajuda" id="ajuda-pdf">Compara a impressão digital (SHA‑256) do arquivo, calculada neste navegador, com os documentos e certificados registrados. O arquivo não sai do seu computador.</div></div>
        <div class="acoes"><button class="btn btn-acao" id="validar">Validar</button></div></form></div></section>
      <div id="resultado" aria-live="polite"></div>`);
    $("#form-val").addEventListener("submit", TT.acao($("#validar"), async () => {
      const f = $("#pdf").files[0];
      if (TT.mostrarErros(f ? [] : [[$("#pdf"), "Escolha um PDF."]], () => {})) return;
      const sha = await TT.u.sha256Arq(f);
      const r = await api().fn("verificar", { acao: "validar_hash", sha256: sha });
      const ok = r && r.encontrado, doc = (r && r.documento) || {};
      $("#resultado").innerHTML = h`<section class="cartao" aria-label="Resultado"><div class="cartao-cab ${ok ? "c-azul" : "c-rosa"}">${ok
        ? h`<span class="st st-assinado">${icone("i-st-assinado")}Arquivo reconhecido</span>` : h`<span class="st st-expirado">${icone("i-st-expirado")}Não reconhecido</span>`}</div>
        <div class="cartao-corpo">${ok ? h`<div class="grade" style="grid-template-columns:1fr 1fr">
          <div><span class="rotulo">Tipo</span><span class="valor">${r.tipo === "final" ? "PDF final assinado" : "PDF original enviado"}</span></div><div><span class="rotulo">Documento</span><span class="valor">${doc.titulo || "-"}</span></div>
          <div><span class="rotulo">Situação</span><span class="valor">${(DOC[doc.status] || [0, doc.status])[1]}</span></div>
          ${doc.codigo_verificacao ? h`<div><span class="rotulo">Código</span><span class="valor"><a href="#/verificar/${doc.codigo_verificacao}">${doc.codigo_verificacao}</a></span></div>` : ""}</div>`
          : h`<p>${f.name} não bate com nenhum registro: o arquivo foi alterado ou não veio deste sistema.</p>`}
        <p class="ajuda">SHA‑256:</p><p class="mono" translate="no">${sha}</p></div></section>`.s;
    }));
  };
})(window.TT);
