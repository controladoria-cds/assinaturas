// Posicionar assinatura: PDF visível, uma caixa 166x41 pt por signatário (pagina/x/y nos hidden de cada linha).
// Adaptado para SPA: window.TT.posicionar(aoCarregar) inicia no DOM atual; raiz._pags() devolve as paginas (wPt/hPt).
window.TT = window.TT || {};
window.TT.posicionar = function (aoCarregar) {
const raiz = document.getElementById("posicionar");
const arquivo = document.getElementById("id_arquivo");

if (raiz && arquivo) {
  raiz._pags = () => paginas;
  const BOX_W = 166, BOX_H = 41, ESC_MIN = 0.5, ESC_MAX = 2; // tamanho base; cada signatario tem uma escala (hidden "escala")
  const chips = document.getElementById("pos-chips");
  const estado = document.getElementById("pos-estado");
  const painel = document.getElementById("pos-paginas");
  const linhas = [...document.querySelectorAll(".linha-sig")].map((el, i) => ({
    i,
    el,
    nome: el.querySelector('[name="nome"]'),
    email: el.querySelector('[name="email"]'),
    pagina: el.querySelector('[name="pagina"]'),
    x: el.querySelector('[name="x"]'),
    y: el.querySelector('[name="y"]'),
    caixa: null,
  }));
  linhas.forEach((l) => { // escala por signatario: input hidden criado aqui, lido por views-staff.lerPosicoes
    l.escala = l.el.querySelector('[name="escala"]') || Object.assign(document.createElement("input"), { type: "hidden", name: "escala", value: "1" });
    if (!l.escala.parentNode) l.el.append(l.escala);
  });
  const esc = (l) => Math.min(Math.max(Number(l.escala.value) || 1, ESC_MIN), ESC_MAX);
  const bw = (l) => BOX_W * esc(l), bh = (l) => BOX_H * esc(l);
  let paginas = []; // { n, wrap, wPt, hPt }
  let ativo = -1;
  let pagSel = 1;
  let token = 0;

  const rotulo = (l) => l.nome.value.trim() || l.email.value.trim();
  const preenchida = (l) => rotulo(l) !== "";
  const num = (v) => (v === "" || v == null ? NaN : Number(v));
  const tem = (l) => Number.isFinite(num(l.pagina.value)) && Number.isFinite(num(l.x.value)) && Number.isFinite(num(l.y.value));
  const clamp = (v, max) => Math.min(Math.max(v, 0), max);
  const dizer = (msg, erro = false) => {
    estado.textContent = msg;
    estado.hidden = !msg;
    estado.setAttribute("role", erro ? "alert" : "status");
    estado.classList.toggle("pos-erro", erro);
  };

  function grava(l, pagina, x, y) {
    const p = paginas[pagina - 1];
    const fx = bw(l) / p.wPt, fy = bh(l) / p.hPt;
    l.pagina.value = String(pagina);
    l.x.value = clamp(x, 1 - fx).toFixed(4);
    l.y.value = clamp(y, 1 - fy).toFixed(4);
    desenha(l);
    chipsRender();
  }

  function limpa(l) {
    l.pagina.value = l.x.value = l.y.value = "";
    desenha(l);
    chipsRender();
  }

  function desenha(l) {
    if (l.caixa) { l.caixa.remove(); l.caixa = null; }
    const p = paginas[num(l.pagina.value) - 1];
    if (!p || !preenchida(l) || !tem(l)) return;
    const c = document.createElement("div");
    c.className = `pos-caixa cor-${l.i % 6}`;
    c.tabIndex = 0;
    c.setAttribute("role", "button");
    c.style.left = `${num(l.x.value) * 100}%`;
    c.style.top = `${num(l.y.value) * 100}%`;
    c.style.width = `${(bw(l) / p.wPt) * 100}%`;
    c.style.height = `${(bh(l) / p.hPt) * 100}%`;
    c.style.setProperty("--pt", `${(100 / p.wPt) * esc(l)}cqw`); // 1 pt do PDF na tela; o texto escala com a pagina
    // Previa do carimbo final (mesmo texto/layout do PDF); o numero identifica o signatario.
    c.innerHTML = '<b class="pos-num"></b><span class="pos-txt">Assinado eletronicamente por:<br><span class="pos-nome"></span><br>CPF: ***.000.000-**<br>Data: 00/00/0000 00:00:00 -03:00</span>';
    c.querySelector(".pos-num").textContent = l.i + 1;
    c.querySelector(".pos-nome").textContent = rotulo(l);
    c.setAttribute("aria-label", `Assinatura de ${rotulo(l)}, ordem ${l.i + 1}, página ${l.pagina.value}. Use as setas para mover, + e - para mudar o tamanho; Delete remove.`);
    c.classList.toggle("ativa", l.i === ativo);
    c.addEventListener("focus", () => escolher(l.i, false));
    c.addEventListener("keydown", (e) => teclado(e, l));
    c.addEventListener("pointerdown", (e) => arrastar(e, l, p, c));
    p.wrap.append(c);
    l.caixa = c;
  }

  // Muda o tamanho do carimbo (passo de 10%) mantendo o canto superior esquerdo; o texto do PDF escala junto.
  function redimensionar(l, delta) {
    l.escala.value = String(Math.min(Math.max(+(esc(l) + delta).toFixed(2), ESC_MIN), ESC_MAX));
    grava(l, num(l.pagina.value), num(l.x.value), num(l.y.value));
  }

  function teclado(e, l) {
    if (e.key === "+" || e.key === "-") { e.preventDefault(); redimensionar(l, e.key === "+" ? 0.1 : -0.1); l.caixa.focus(); return; }
    const passo = e.shiftKey ? 0.05 : 0.01;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) {
      e.preventDefault();
      grava(l, num(l.pagina.value), num(l.x.value) + d[0] * passo, num(l.y.value) + d[1] * passo);
      l.caixa.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      escolher(l.i, false); // seleciona este signatário (setas movem, Delete remove)
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      limpa(l);
    }
  }

  // Arrasta a caixa; mantém o deslocamento do ponteiro dentro dela.
  function arrastar(e, l, p, c) {
    if (e.button > 0) return;
    e.preventDefault();
    escolher(l.i, false);
    const r = p.wrap.getBoundingClientRect();
    const cr = c.getBoundingClientRect();
    const dx = e.clientX - cr.left, dy = e.clientY - cr.top;
    c.setPointerCapture(e.pointerId);
    c.classList.add("arrastando");
    const mover = (ev) => {
      c.style.left = `${clamp((ev.clientX - dx - r.left) / r.width, 1 - bw(l) / p.wPt) * 100}%`;
      c.style.top = `${clamp((ev.clientY - dy - r.top) / r.height, 1 - bh(l) / p.hPt) * 100}%`;
    };
    const fim = (ev) => {
      c.removeEventListener("pointermove", mover);
      c.removeEventListener("pointerup", fim);
      c.removeEventListener("pointercancel", fim);
      c.classList.remove("arrastando");
      grava(l, p.n, (ev.clientX - dx - r.left) / r.width, (ev.clientY - dy - r.top) / r.height);
      l.caixa.focus();
    };
    c.addEventListener("pointermove", mover);
    c.addEventListener("pointerup", fim);
    c.addEventListener("pointercancel", fim);
  }

  function colocar(e, p) {
    const l = linhas[ativo];
    if (!l || e.target !== p.canvas) return;
    const r = p.wrap.getBoundingClientRect();
    grava(l, p.n,
      (e.clientX - r.left) / r.width - bw(l) / p.wPt / 2,
      (e.clientY - r.top) / r.height - bh(l) / p.hPt / 2);
    l.caixa.focus();
  }

  function escolher(i, foco = true) {
    ativo = i;
    chipsRender();
    linhas.forEach((l) => l.caixa && l.caixa.classList.toggle("ativa", l.i === i));
    if (foco) {
      const l = linhas[i];
      if (l && l.caixa) {
        l.caixa.scrollIntoView({ block: "nearest" });
        l.caixa.focus({ preventScroll: true });
      }
    }
  }

  function chipsRender() {
    const preench = linhas.filter(preenchida);
    if (!preench.length) { chips.replaceChildren(); ativo = -1; return; }
    if (!preench.some((l) => l.i === ativo)) ativo = preench[0].i;
    const nos = preench.map((l) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pos-chip cor-${l.i % 6}`;
      b.setAttribute("aria-pressed", l.i === ativo);
      const pos = tem(l) ? `pág. ${l.pagina.value}` : "sem posição";
      b.innerHTML = '<b class="pos-num"></b><span class="pos-nome"></span><small></small>';
      b.querySelector(".pos-num").textContent = l.i + 1;
      b.querySelector(".pos-nome").textContent = rotulo(l);
      b.querySelector("small").textContent = pos;
      b.addEventListener("click", () => escolher(l.i));
      return b;
    });
    const rem = document.createElement("button");
    rem.type = "button";
    rem.className = "btn btn-peq";
    rem.textContent = "Remover posição";
    rem.disabled = !tem(linhas[ativo]);
    rem.addEventListener("click", () => { limpa(linhas[ativo]); });
    const tam = (rotulo, aria, delta) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-peq"; b.textContent = rotulo; b.setAttribute("aria-label", aria);
      b.disabled = !tem(linhas[ativo]);
      b.addEventListener("click", () => { const l = linhas[ativo]; redimensionar(l, delta); l.caixa.focus(); });
      return b;
    };
    const menor = tam("Menor", "Diminuir o carimbo", -0.1), maior = tam("Maior", "Aumentar o carimbo", 0.1);
    // Alternativa ao clique no canvas: coloca a caixa do ativo na página escolhida (depois move com as setas).
    const ctl = document.createElement("span");
    ctl.className = "pos-pag-ctl";
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Página");
    sel.name = "pos-pagina";
    paginas.forEach((p) => sel.append(new Option(`Página ${p.n}`, p.n)));
    if (paginas.length) sel.value = String(Math.min(pagSel, paginas.length));
    const col = document.createElement("button");
    col.type = "button";
    col.className = "btn btn-peq";
    col.disabled = !paginas.length;
    const rotCol = () => { col.textContent = `Colocar na página ${sel.value || ""}`.trim(); };
    rotCol();
    sel.addEventListener("change", () => { pagSel = Number(sel.value); rotCol(); });
    col.addEventListener("click", () => { const l = linhas[ativo]; if (l) { grava(l, Number(sel.value), 0.1, 0.1); l.caixa.focus(); } });
    ctl.append(sel, col);
    chips.replaceChildren(...nos, menor, maior, rem, ctl);
  }

  async function carregar() {
    const meu = ++token;
    paginas = [];
    painel.replaceChildren();
    linhas.forEach((l) => (l.caixa = null));
    const f = arquivo.files && arquivo.files[0];
    if (!f) { dizer("Escolha o arquivo PDF para posicionar as assinaturas."); return; }
    dizer("Carregando o PDF…");
    painel.setAttribute("aria-busy", "true");
    try {
      const pdfjs = await import(raiz.dataset.moduloPdf);
      pdfjs.GlobalWorkerOptions.workerSrc = raiz.dataset.workerPdf;
      const doc = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise;
      if (meu !== token) return;
      const larg = Math.min(painel.clientWidth || 700, 760);
      const escala = window.devicePixelRatio || 1;
      // Desenha a página só quando ela chega perto da área visível (PDF grande não trava a tela).
      const obs = new IntersectionObserver((es) => es.forEach((e) => {
        if (e.isIntersecting) { obs.unobserve(e.target); paginas[Number(e.target.dataset.pagina) - 1].render(); }
      }), { root: painel, rootMargin: "600px 0px" });
      for (let n = 1; n <= doc.numPages; n++) {
        const pg = await doc.getPage(n);
        if (meu !== token) { obs.disconnect(); return; }
        if (n % 5 === 0) { dizer(`Lendo o PDF… página ${n} de ${doc.numPages}`); await new Promise((r) => setTimeout(r)); } // devolve o controle à tela
        const v1 = pg.getViewport({ scale: 1 });
        const vp = pg.getViewport({ scale: (larg / v1.width) * escala });
        const wrap = document.createElement("div");
        wrap.className = "pos-pagina";
        wrap.style.aspectRatio = `${v1.width} / ${v1.height}`;
        wrap.dataset.pagina = n;
        const p = { n, wrap, canvas: null, wPt: v1.width, hPt: v1.height };
        p.render = () => {
          if (p.canvas) return;
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          canvas.setAttribute("aria-label", `Página ${n} de ${doc.numPages}. Clique para posicionar a assinatura.`);
          wrap.prepend(canvas);
          p.canvas = canvas;
          pg.render({ canvasContext: canvas.getContext("2d"), viewport: vp });
        };
        wrap.addEventListener("click", (e) => colocar(e, p));
        paginas.push(p);
        painel.append(wrap);
        obs.observe(wrap);
      }
      painel.removeAttribute("aria-busy");
      if (aoCarregar) aoCarregar(paginas, linhas);
      linhas.forEach(desenha);
      chipsRender();
      dizer(`${doc.numPages} página(s). Escolha o signatário e clique na página.`);
    } catch (err) {
      if (meu !== token) return;
      painel.replaceChildren();
      painel.removeAttribute("aria-busy");
      paginas = [];
      dizer("Não foi possível ler o PDF para posicionar. Você ainda pode criar o documento: a assinatura vai na posição padrão.", true);
    }
  }

  arquivo.addEventListener("change", carregar);
  linhas.forEach((l) => {
    for (const campo of [l.nome, l.email]) {
      campo.addEventListener("input", () => { desenha(l); chipsRender(); });
    }
  });
  chipsRender();
  carregar();
}
};
