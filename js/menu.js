// Gaveta do menu no mobile e fechamento dos pop-ups. Sem JS o menu fica como lista no topo.
const html = document.documentElement;
const menu = document.getElementById("menu");
const botao = document.getElementById("menu-botao");
const fundo = document.getElementById("menu-fundo");
const mobile = window.matchMedia("(max-width: 899px)");

if (menu && botao && fundo) {
  html.classList.add("js");
  botao.hidden = false;

  const aberto = () => botao.getAttribute("aria-expanded") === "true";
  const focaveis = () => [...menu.querySelectorAll("a[href],button")].filter((x) => x.offsetParent !== null);

  function mostrar(abrir, devolverFoco = true) {
    botao.setAttribute("aria-expanded", String(abrir));
    botao.setAttribute("aria-label", abrir ? "Fechar menu" : "Abrir menu");
    html.classList.toggle("menu-aberto", abrir);
    fundo.hidden = !abrir;
    menu.inert = mobile.matches && !abrir; // fechado no mobile: fora da ordem de Tab
    for (const el of document.querySelectorAll(".area,.barra")) el.inert = abrir && mobile.matches; // gaveta aberta: resto fora do foco/leitor
    if (abrir) focaveis()[0]?.focus();
    else if (devolverFoco) botao.focus();
  }

  botao.addEventListener("click", () => mostrar(!aberto()));
  fundo.addEventListener("click", () => mostrar(false));
  document.getElementById("menu-fechar")?.addEventListener("click", () => mostrar(false));
  menu.addEventListener("click", (e) => { if (e.target.closest("a") && aberto()) mostrar(false, false); });
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !aberto()) return;
    const f = focaveis();
    const dentro = f.indexOf(document.activeElement);
    if (e.shiftKey && dentro <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && dentro === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });
  mobile.addEventListener("change", () => mostrar(false, false));
  mostrar(false, false);
}

// pop-ups <details>: Esc e clique fora fecham
const pops = [...document.querySelectorAll("details.pop")];
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && html.classList.contains("menu-aberto")) return mostrar_fecha();
  const p = pops.find((d) => d.open);
  if (e.key === "Escape" && p) { p.open = false; p.querySelector("summary").focus(); }
});
document.addEventListener("click", (e) => pops.forEach((d) => { if (d.open && !d.contains(e.target)) d.open = false; }));
pops.forEach((d) => d.addEventListener("toggle", () => d.open && pops.forEach((o) => { if (o !== d) o.open = false; })));

function mostrar_fecha() {
  if (botao && html.classList.contains("menu-aberto")) botao.click();
}
