// Hash router, guarda de acesso (login e-mail/senha + perfis_termos) e casca do app.
window.TT = window.TT || {};
(function (TT) {
  const V = TT.V;
  // [padrão, handler, público?, item do menu]
  const ROTAS = [
    [/^\/$/, "lista", false, "lista"], [/^\/novo$/, "novo", false, "novo"], [/^\/documento\/([^/]+)$/, "detalhe", false, "lista"],
    [/^\/posicionar\/([^/]+)$/, "posicionar", false, "lista"], [/^\/lote$/, "lote", false, "lote"], [/^\/modelos$/, "modelos", false, "modelos"],
    [/^\/portaria$/, "portaria", false, "portaria"],
    [/^\/auditoria$/, "auditoria", false, "auditoria"], [/^\/validar$/, "validar", false, "validar"],
    [/^\/verificar\/([^/]+)$/, "verificar", true], [/^\/assinar\/(.+)$/, "assinar", true], [/^\/entrar$/, "entrar", true],
    [/^\/agente$/, "agente", false, "agente"], [/^\/senha$/, "senha", false, "senha"], [/^\/usuarios$/, "usuarios", false, "usuarios"],
  ];
  const $ = (s) => document.querySelector(s);
  let sessao = null, ultima = "", seq = 0;

  TT.iniciar = async () => {
    try { sessao = await TT.api.init(); } catch (e) { sessao = null; console.error(e); }
    TT.sessao = sessao;
    const nome = sessao ? sessao.nome || sessao.login || "Usuário" : "";
    $("#usuario-nome").textContent = nome;
    $("#avatar").textContent = nome.slice(0, 2).toUpperCase();
    $("#menu-usuarios").hidden = !(sessao && sessao.admin);
    const so = !!(sessao && sessao.consulta); // Consulta: sem criar, lote, modelos nem agente
    ["#menu-novo", "#menu-lote", "#menu-portaria", "#menu-modelos", "#menu-agente"].forEach((s) => { const e = $(s); if (e) e.hidden = so; });
    // Portaria: o menu fica so com Documentos (leitura), Termos Portaria e Agente de e-mail.
    const porta = !!(sessao && sessao.portaria);
    document.querySelectorAll("#menu li, #menu-novo").forEach((e) => {
      if (["menu-docs", "menu-portaria", "menu-agente"].includes(e.id)) return;
      if (porta) e.hidden = true; else if (!["menu-novo", "menu-lote", "menu-modelos", "menu-usuarios"].includes(e.id)) e.hidden = false;
    });
    if (porta) $("#menu-adm").open = true;
  };

  // Depois do login: senha provisória -> trocar; com acesso -> rota pedida; sem acesso -> tela de entrar (aguardando).
  TT.aposLogin = async () => {
    await TT.iniciar();
    if (sessao && sessao.acesso) { if (sessao.trocar) location.hash = "#/senha"; else TT.voltar(); } else TT.rota();
  };

  // Formulários com dados digitados registram TT.sujo = () => boolean; sair da rota ou da página pede confirmação.
  window.addEventListener("beforeunload", (e) => { if (TT.sujo && TT.sujo()) { e.preventDefault(); e.returnValue = ""; } });
  let ignorar = false;
  TT.rota = async () => {
    if (ignorar) { ignorar = false; return; }
    const bruto = location.hash.slice(1) || "/";
    if (TT.sujo && TT.sujo() && ultima !== bruto) {
      const sair = await TT.dialogo({ titulo: "Sair sem salvar?", texto: "Você digitou dados que ainda não foram salvos. Se sair agora, eles serão perdidos.", confirmar: "Sair sem salvar", cancelar: "Continuar editando", perigo: true });
      if (!sair) { ignorar = true; location.hash = "#" + ultima; return; }
    }
    TT.sujo = null;
    const eu = ++seq;
    const [caminho, qs] = bruto.split("?");
    const q = new URLSearchParams(qs || "");
    const achada = ROTAS.find((r) => r[0].test(caminho));
    const publica = achada ? achada[2] : false;
    let nome = achada ? achada[1] : null;
    if (nome && !publica && !sessao) { TT.guardarVolta(bruto); location.hash = "#/entrar"; return; }
    if (sessao && nome && nome !== "senha" && sessao.trocar && !publica) { TT.guardarVolta(bruto); location.hash = "#/senha"; return; } // senha provisória
    if (nome && !publica && nome !== "senha" && !sessao.acesso) { location.hash = "#/entrar"; return; } // entrar mostra "aguardando liberação"
    if (sessao && sessao.consulta && ["novo", "posicionar", "lote", "portaria", "modelos", "agente"].includes(nome)) { location.hash = "#/"; return; }
    if (sessao && sessao.portaria && nome && !publica && !["lista", "detalhe", "portaria", "agente", "senha", "entrar"].includes(nome)) { location.hash = "#/portaria"; return; }
    if (nome === "usuarios" && !sessao.admin) { location.hash = "#/"; return; }
    if (nome === "entrar" && sessao && sessao.acesso) { sessao.trocar ? (location.hash = "#/senha") : TT.voltar(); return; }
    $("#shell").hidden = publica;
    $("#pub").hidden = !publica;
    document.body.classList.toggle("publico", publica);
    const el = publica ? $("#pub-conteudo") : $("#vista");
    if (ultima !== bruto) TT.limparMsg();
    document.querySelectorAll("#menu [data-rota]").forEach((a) => {
      if (achada && a.dataset.rota === achada[3]) { a.setAttribute("aria-current", "page"); const g = a.closest("#menu-adm"); if (g) g.open = true; } else a.removeAttribute("aria-current");
    });
    try {
      if (!nome) {
        TT.titulo("Página não encontrada");
        el.innerHTML = '<div class="vazio">Página não encontrada. <a href="#/">Voltar aos documentos</a>.</div>';
      } else await V[nome](achada[0].exec(caminho).slice(1), q, el);
    } catch (e) {
      if (eu !== seq) return;
      el.innerHTML = TT.u.h`<div class="vazio" role="alert">Não foi possível carregar: ${e.message || e}. <a href="#${bruto}">Tentar de novo</a>.</div>`.s;
    }
    if (eu !== seq) return;
    if (ultima !== bruto) {
      window.scrollTo(0, 0);
      (publica ? $("#pub-conteudo") : $("#conteudo")).focus({ preventScroll: true });
    }
    ultima = bruto;
  };

  // Rota pedida antes do login (sobrevive ao redirecionamento do OAuth).
  TT.guardarVolta = (h) => { if (h && h !== "/" && !/^\/entrar/.test(h)) try { sessionStorage.setItem("tt_volta", h); } catch (_) { /* sem storage */ } };
  TT.voltar = () => {
    let h = "/";
    try { h = sessionStorage.getItem("tt_volta") || "/"; sessionStorage.removeItem("tt_volta"); } catch (_) { /* sem storage */ }
    location.hash = "#" + h;
  };

  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // deixa abrir em nova aba
    const f = e.target.closest("[data-foco]"); // "pular para o conteúdo" sem mexer no hash
    if (f) { e.preventDefault(); const m = document.getElementById($("#pub").hidden ? "conteudo" : "pub-conteudo"); m.focus(); m.scrollIntoView(); return; }
    const a = e.target.closest("a[href^='#/']");
    if (a && a.getAttribute("href") === location.hash) { e.preventDefault(); ultima = ""; TT.rota(); } // mesmo link = recarrega
  });
  $("#alterar-senha").addEventListener("click", () => { document.querySelector(".pop-user").open = false; location.hash = "#/senha"; });
  $("#sair").addEventListener("click", async () => { await TT.api.sair(); await TT.iniciar(); location.hash = "#/entrar"; TT.rota(); });
  window.addEventListener("hashchange", TT.rota);
  if (TT.MOCK) {
    const f = document.createElement("p");
    f.className = "mock-faixa";
    f.textContent = "Modo demonstração (?mock=1): dados falsos em memória. Código de assinatura: 123456. Link de assinatura de teste: #/assinar/demo";
    document.body.append(f);
  }
  TT.iniciar().then(TT.rota);
})(window.TT);
