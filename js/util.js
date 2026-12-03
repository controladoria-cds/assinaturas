// Utilitários: template HTML com escape, formatação, hash, CSV, CPF. Namespace window.TT.
window.TT = window.TT || {};
(function (TT) {
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const raw = (s) => new Raw(s);
  const um = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(um).join("") : esc(v));
  // h`<p>${texto}</p>`: interpolações escapadas; Raw/arrays de Raw passam direto.
  const h = (t, ...v) => raw(t.reduce((a, s, i) => a + s + (i < v.length ? um(v[i]) : ""), ""));
  const icone = (id) => h`<svg class="ic" aria-hidden="true"><use href="#${id}"/></svg>`;

  const DOC = {
    rascunho: ["pendente", "Rascunho"],
    pendente: ["enviado", "Aguardando assinaturas"],
    concluido: ["assinado", "Concluído"],
    recusado: ["recusado", "Recusado"],
    cancelado: ["cancelado", "Cancelado"],
    expirado: ["expirado", "Expirado"],
  };
  const SIG = {
    aguardando: ["pendente", "Aguardando"],
    liberado: ["enviado", "Liberado"],
    assinado: ["assinado", "Assinado"],
    recusado: ["recusado", "Recusou"],
  };
  const st = (mapa, k) => {
    const [c, r] = mapa[k] || ["pendente", k || "-"];
    return h`<span class="st st-${c}">${icone("i-st-" + c)}${r}</span>`;
  };
  const EVENTOS = {
    documento_criado: "Documento criado", documento_enviado: "Enviado para assinatura", convite_enviado: "Convite enviado",
    lembrete_enviado: "Lembrete enviado", otp_enviado: "Código enviado", otp_invalido: "Código inválido",
    documento_aberto: "Documento aberto", assinado: "Assinado", assinatura: "Assinado", recusado: "Recusado",
    cancelado: "Cancelado", concluido: "Concluído", expirado: "Expirado", posicoes_salvas: "Posições definidas",
  };
  const rotuloEvento = (e) => EVENTOS[e] || String(e || "-").replace(/_/g, " ");

  const fmtDH = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
  const fmtD = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
  const dh = (iso) => (iso ? fmtDH.format(new Date(iso)) : "-");
  const dd = (d) => (d ? fmtD.format(new Date(String(d).slice(0, 10) + "T00:00:00Z")) : "-");

  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const sha256 = async (dados) => hex(await crypto.subtle.digest("SHA-256", dados)); // ArrayBuffer ou Uint8Array
  const sha256Arq = async (f) => hex(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
  const sha256Txt = async (t) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));

  function cpfValido(c) {
    const d = String(c || "").replace(/\D/g, "");
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    for (const n of [9, 10]) {
      let s = 0;
      for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i);
      if (((s * 10) % 11) % 10 !== +d[n]) return false;
    }
    return true;
  }
  const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  const lista = (t) => String(t || "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

  // CSV simples (aspas duplas, separador , ou ;). Devolve [{coluna: valor}] com colunas em minúsculas sem acento.
  function csv(texto) {
    texto = texto.replace(/^﻿/, "");
    const sep = (texto.split("\n")[0].match(/;/g) || []).length > (texto.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
    const linhas = [];
    let l = [], c = "", asp = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (asp) {
        if (ch === '"' && texto[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') asp = false; else c += ch;
      } else if (ch === '"') asp = true;
      else if (ch === sep) { l.push(c); c = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && texto[i + 1] === "\n") i++; l.push(c); c = ""; linhas.push(l); l = []; }
      else c += ch;
    }
    if (c !== "" || l.length) { l.push(c); linhas.push(l); }
    const norm = (s) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "_");
    const [cab, ...resto] = linhas.filter((x) => x.some((y) => y.trim() !== ""));
    if (!cab) return [];
    const cols = cab.map(norm);
    return resto.map((r) => Object.fromEntries(cols.map((k, i) => [k, (r[i] || "").trim()])));
  }

  // Fração da página (topo-esquerda, 0..1) <-> ponto PDF (y do topo, como o backend: y = H - topo - h).
  const BOX_W = 166, BOX_H = 41;
  const paraPontos = (p, fx, fy) => ({ x: +(fx * p.wPt).toFixed(2), y: +(fy * p.hPt).toFixed(2) });
  const paraFracao = (p, x, y) => ({ x: x / p.wPt, y: y / p.hPt });

  function baixar(blob, nome) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const base = () => (TT.MOCK ? location.href.split("#")[0] : location.href.split("#")[0].replace(/\?.*$/, ""));
  const linkAssinar = (token) => base() + "#/assinar/" + token;
  const linkVerificar = (cod) => base() + "#/verificar/" + cod;

  const mascaraCpf = (v) => { const n = String(v ?? "").replace(/\D/g, "").slice(0, 11); return n.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1-$2"); };
  // Mascara automatica em todo campo name="cpf" (inclusive os criados depois). shortcut: cursor vai ao fim se editar no meio.
  document.addEventListener("input", (e) => { if (e.target.name === "cpf") e.target.value = mascaraCpf(e.target.value); });
  TT.u = { mascaraCpf, esc, raw, h, icone, DOC, SIG, st, rotuloEvento, dh, dd, sha256, sha256Arq, sha256Txt, cpfValido, emailValido, lista, csv, BOX_W, BOX_H, paraPontos, paraFracao, baixar, linkAssinar, linkVerificar };

})(window.TT);
