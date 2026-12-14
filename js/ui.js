// UI compartilhada: mensagens (região live), botão ocupado, copiar, diálogo, erros por campo.
window.TT = window.TT || {};
(function (TT) {
  const { h } = TT.u;
  const $ = (s, r = document) => r.querySelector(s);

  // Erro de validação com texto próprio (pt-BR, seguro para mostrar); os demais vão ao console.
  TT.Local = (m) => Object.assign(new Error(m), { local: true });

  // Região fixa #msgs (sempre no DOM, aria-live): o texto muda dentro dela.
  TT.msg = (texto, tipo = "success") => {
    const box = $("#msgs");
    if (!box) return;
    box.setAttribute("aria-live", tipo === "error" ? "assertive" : "polite");
    box.replaceChildren();
    const ul = document.createElement("ul"), li = document.createElement("li");
    ul.className = "msgs";
    li.className = tipo;
    li.textContent = texto;
    ul.append(li);
    box.append(ul);
  };
  TT.limparMsg = () => { const b = $("#msgs"); if (b) b.replaceChildren(); };

  // Botão ocupado: "Rótulo…", aria-busy e desabilitado durante a requisição. aoErro(mensagem, erro).
  TT.acao = (btn, fn, aoErro) => async (e) => {
    e && e.preventDefault && e.preventDefault();
    if (btn.disabled) return;
    const t = btn.textContent, busy = t.replace(/…$/, "") + "…";
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.textContent = busy;
    try { await fn(); } catch (err) {
      console.error(err);
      (aoErro || ((m, e) => TT.msg(TT.erroAmigavel(e, { servidor: true }), "error")))(err.message || String(err), err);
    } finally {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      if (btn.textContent === busy) btn.textContent = t;
    }
  };

  // Copiar: qualquer [data-copiar] (delegado). "Copiado" volta a "Copiar" e é anunciado na região #live.
  TT.copiar = async (btn, txt) => {
    const orig = btn.dataset.rot || btn.textContent, live = $("#live");
    btn.dataset.rot = orig;
    let ok = true;
    try { await navigator.clipboard.writeText(txt); } catch (_) { ok = false; const i = btn.parentElement.querySelector("input"); if (i) i.select(); }
    btn.textContent = ok ? "Copiado" : "Selecionado";
    if (live) { live.textContent = ""; setTimeout(() => { live.textContent = ok ? "Copiado para a área de transferência." : "Texto selecionado; use Ctrl+C."; }, 50); }
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.textContent = orig; if (live) live.textContent = ""; }, 2000);
  };
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-copiar]"); if (b) TT.copiar(b, b.dataset.copiar); });

  // Ao sair do campo: nome de pessoa com iniciais maiúsculas (de, da, dos... minúsculas) e e-mail todo minúsculo.
  TT.nomeProprio = (t) => t.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR")
    .replace(/(^|[\s\-'’])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase("pt-BR"))
    .replace(/ (De|Da|Do|Das|Dos|E)(?= )/g, (m) => m.toLowerCase());
  document.addEventListener("change", (e) => {
    const i = e.target;
    if (!i.matches || !i.matches("input")) return;
    // #m-nome é o nome de um modelo de termo, não de pessoa.
    const v = i.matches("[type=email], [name=email]") ? i.value.trim().toLowerCase()
      : i.matches("[name=nome]:not(#m-nome), #p-entregue_por") ? TT.nomeProprio(i.value) : i.value;
    if (v !== i.value) { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); }
  }, true);

  // Erros junto ao campo (aria-invalid + aria-describedby), foco no primeiro.
  let n = 0;
  const restaurar = (i) => {
    i.removeAttribute("aria-invalid");
    if (i.dataset.descOrig) i.setAttribute("aria-describedby", i.dataset.descOrig); else i.removeAttribute("aria-describedby");
    delete i.dataset.descOrig;
  };
  TT.limparErros = (root = document) => {
    root.querySelectorAll("[data-erro-campo]").forEach((x) => x.remove());
    root.querySelectorAll("[aria-invalid]").forEach(restaurar);
  };
  TT.campoErro = (el, msg) => {
    const d = document.createElement("div");
    d.className = "erro";
    d.id = "erro-" + ++n;
    d.dataset.erroCampo = "1";
    d.textContent = msg;
    el.setAttribute("aria-invalid", "true");
    el.dataset.descOrig = el.getAttribute("aria-describedby") || ""; // ajuda original continua anunciada
    el.setAttribute("aria-describedby", (el.dataset.descOrig + " " + d.id).trim());
    (el.closest(".campo") || el.closest(".linha-sig") || el.parentElement).append(d);
  };
  // lista: [[elemento|null, mensagem]]; resumo(mensagens) pinta o resumo no topo. Devolve true se houve erro.
  TT.mostrarErros = (lista, resumo) => {
    TT.limparErros();
    if (!lista.length) return false;
    lista.forEach(([el, m]) => el && TT.campoErro(el, m));
    resumo(lista.map((x) => x[1]));
    const p = $("[aria-invalid]");
    if (p) { p.scrollIntoView({ block: "center" }); p.focus(); }
    return true;
  };
  document.addEventListener("input", (e) => {
    const i = e.target;
    if (i.getAttribute && i.getAttribute("aria-invalid")) {
      (i.getAttribute("aria-describedby") || "").split(" ").forEach((id) => { const d = document.getElementById(id); if (d && d.dataset.erroCampo) d.remove(); });
      restaurar(i);
    }
  });

  // Mensagens de erro para o signatário (sem texto técnico do servidor).
  const AMIGAVEL = {
    otp_errado: "Código incorreto. Confira e tente de novo.", otp_expirado: "O código venceu. Peça um novo.", otp_bloqueado: "Muitas tentativas. Peça um novo código.",
    otp_formato: "O código tem 6 dígitos.", intervalo: "Aguarde um minuto para pedir outro código.", limite: "Limite de códigos por dia atingido. Fale com quem enviou.",
    motivo_obrigatorio: "Informe o motivo.", link_invalido: "Link inválido. Peça um novo a quem enviou.", documento_alterado: "O arquivo foi alterado e a assinatura foi bloqueada. Fale com quem enviou.",
    estado_invalido: "Este documento não pode mais ser assinado.", nao_encontrado: "Código não encontrado.",
  };
  Object.assign(AMIGAVEL, {
    proprio_admin: "Você não pode fazer isso com a sua própria conta.", ultimo_admin: "Esta é a última conta de administrador. Crie outro administrador antes.",
    email_existente: "Este e-mail já tem conta. Use outro ou redefina a senha.", usuario_existente: "Este e-mail já tem conta. Use outro ou redefina a senha.",
    email_duplicado: "Este e-mail já tem conta. Use outro ou redefina a senha.", ja_existe: "Este e-mail já tem conta. Use outro ou redefina a senha.",
  });
  // servidor:true (equipe): mostra a mensagem pt-BR do backend quando há código de erro conhecido de 4xx; senão, texto fixo.
  TT.erroAmigavel = (err, { servidor = false } = {}) => {
    if (err && err.local) return err.message;
    if (err && AMIGAVEL[err.codigo]) return AMIGAVEL[err.codigo];
    if (err && /already|exist|já existe|ja existe/i.test(err.message || "")) return AMIGAVEL.email_existente;
    if (servidor && err && err.codigo && !/^(interno|db)$/.test(err.codigo) && err.message) return err.message;
    return "Não foi possível concluir agora. Tente de novo em instantes.";
  };

  // Diálogo acessível no lugar de confirm()/prompt(). Resolve true, o texto do motivo, ou null (cancelou).
  TT.dialogo = ({ titulo, texto = "", lista = null, rotulo = "", confirmar = "Confirmar", cancelar = "Voltar", perigo = false }) => new Promise((res) => {
    const d = document.createElement("dialog");
    d.className = "dialogo";
    d.setAttribute("aria-labelledby", "dlg-t");
    if (texto || lista) d.setAttribute("aria-describedby", "dlg-d");
    d.innerHTML = h`<form method="dialog" novalidate><h2 id="dlg-t">${titulo}</h2><div id="dlg-d">${texto ? h`<p>${texto}</p>` : ""}${lista ? h`<ul class="dlg-lista">${lista.map((i) => h`<li>${i}</li>`)}</ul>` : ""}</div>
      ${rotulo ? h`<div class="campo"><label for="dlg-campo">${rotulo}</label><input id="dlg-campo" name="motivo" autocomplete="off" maxlength="300"></div>` : ""}
      <div class="acoes"><button type="button" class="btn" data-n>${cancelar}</button><button class="btn ${perigo ? "btn-perigo" : "btn-acao"}">${confirmar}</button></div></form>`.s;
    let valor = null;
    d.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const c = d.querySelector("#dlg-campo");
      if (c) {
        TT.limparErros(d);
        if (!c.value.trim()) { TT.campoErro(c, "Informe o motivo."); c.focus(); return; }
        valor = c.value.trim();
      } else valor = true;
      d.close();
    });
    d.querySelector("[data-n]").addEventListener("click", () => d.close());
    d.addEventListener("close", () => { d.remove(); res(valor); });
    document.body.append(d);
    d.showModal();
  });
})(window.TT);
