// Conta e acesso: entrar (e-mail + senha), trocar senha (obrigatória no 1º acesso) e usuários (só admin).
window.TT = window.TT || {};
TT.V = TT.V || {};
(function (TT) {
  const { h, icone } = TT.u;
  const $ = (s, r = document) => r.querySelector(s);
  const api = () => TT.api;
  const pub = (el, html) => { el.innerHTML = html.s; };

  // ---------- entrar ----------
  TT.V.entrar = async (p, q, el) => {
    TT.titulo("Entrar");
    const u = api().usuario(), sem = !api().configurado;
    if (sem) console.warn("Supabase não configurado: preencha js/config.js (ou config.local.js).");
    if (u && !u.acesso) { // logado sem acesso: explica, sem voltar ao login em loop
      pub(el, h`<div class="centro"><h1>Entrar</h1>
        ${u.erroPerfil ? h`<p role="alert"><span class="st st-expirado">${icone("i-st-expirado")}Não foi possível ler seu perfil.</span></p>
          <p>Saia e entre de novo. Se continuar, avise a equipe de Treinamento e informe este detalhe: <span class="mono" translate="no">${u.erroPerfil}</span></p>`
        : h`<p><span class="st st-expirado">${icone("i-st-pendente")}Aguardando liberação</span></p>
          <p>Você entrou como <strong>${u.email}</strong>, mas o acesso ainda não foi liberado${u.semPerfil ? " (sem perfil cadastrado)" : ""}. Peça a um administrador para liberar sua conta.</p>`}
        <p><button class="btn" id="sair-aqui">Sair</button></p></div>`);
      $("#sair-aqui").addEventListener("click", async () => { await api().sair(); await TT.iniciar(); TT.rota(); });
      return;
    }
    pub(el, h`<div class="centro"><h1>Entrar</h1>
      ${sem ? h`<p><span class="st st-expirado">${icone("i-st-expirado")}Entrada indisponível no momento</span></p><p>Avise a equipe de Treinamento.</p>` : h`
      <p>Acesso da equipe de Treinamento.</p>
      <ul class="msgs" id="e-erro" role="alert" hidden></ul>
      <form id="form-entrar" novalidate>
        <div class="campo"><label for="e-email">E-mail</label><input id="e-email" name="email" type="email" autocomplete="username" inputmode="email" spellcheck="false" required></div>
        <div class="campo"><label for="e-senha">Senha</label><input id="e-senha" name="senha" type="password" autocomplete="current-password" required></div>
        <div class="acoes"><button class="btn btn-acao" id="entrar">Entrar</button></div></form>`}</div>`);
    const f = $("#form-entrar");
    if (!f) return;
    const erro = (m) => { const e = $("#e-erro"); e.hidden = false; e.innerHTML = h`<li class="error">${m}</li>`.s; };
    f.addEventListener("submit", TT.acao($("#entrar"), async () => {
      $("#e-erro").hidden = true;
      const email = $("#e-email").value.trim(), senha = $("#e-senha").value;
      if (TT.mostrarErros([...(TT.u.emailValido(email) ? [] : [[$("#e-email"), "Digite um e-mail válido."]]), ...(senha ? [] : [[$("#e-senha"), "Digite a senha."]])], (l) => erro(l.join(" ")))) return;
      await api().entrar(email, senha);
      await TT.aposLogin();
    }, (m, e) => erro(e && e.local ? m : "Não foi possível entrar agora. Tente de novo.")));
    $("#e-email").focus();
  };

  // ---------- trocar senha ----------
  TT.V.senha = async (p, q, el) => {
    const obrig = !!(api().usuario() || {}).trocar;
    TT.titulo(obrig ? "Defina uma nova senha" : "Alterar minha senha");
    el.innerHTML = h`<div class="cabeca"><h1>${obrig ? "Defina uma nova senha" : "Alterar minha senha"}</h1></div>
      ${obrig ? h`<p class="ajuda doc-resumo">Sua senha é provisória. Crie a sua para continuar.</p>` : ""}
      <form id="form-senha" class="folha-form" novalidate>
        <ul class="msgs" id="s-erro" role="alert" hidden></ul>
        <div class="campo"><label for="s-nova">Nova senha</label><input id="s-nova" name="nova" type="password" autocomplete="new-password" minlength="8" maxlength="72" aria-describedby="ajuda-senha" required><div class="ajuda" id="ajuda-senha">Mínimo de 8 caracteres.</div></div>
        <div class="campo"><label for="s-rep">Repita a nova senha</label><input id="s-rep" name="repete" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></div>
        <div class="acoes"><button class="btn btn-acao" id="salvar-senha">Salvar senha</button>${obrig ? "" : h`<a class="btn" href="#/">Cancelar</a>`}</div></form>`.s;
    $("#form-senha").addEventListener("submit", TT.acao($("#salvar-senha"), async () => {
      const n = $("#s-nova").value, r = $("#s-rep").value, E = [];
      if (n.length < 8) E.push([$("#s-nova"), "A senha precisa ter no mínimo 8 caracteres."]);
      else if (n !== r) E.push([$("#s-rep"), "As duas senhas não são iguais."]);
      if (TT.mostrarErros(E, (l) => { const e = $("#s-erro"); e.hidden = false; e.innerHTML = h`<li class="error">${l.join(" ")}</li>`.s; })) return;
      try { await api().trocarSenha(n); } catch (e) { console.error(e); throw TT.Local("Não foi possível salvar a senha agora. Tente de novo."); }
      await TT.iniciar();
      TT.msg("Senha alterada.");
      TT.voltar();
    }, (m) => { const e = $("#s-erro"); e.hidden = false; e.innerHTML = h`<li class="error">${m}</li>`.s; }));
    $("#s-nova").focus();
  };

  // ---------- usuários (admin) ----------
  // Mesma ideia da aba Usuários do controle-saida-mi: criar, buscar, mudar acesso, nova senha, apagar.
  const PAPEIS = [["", "Sem acesso"], ["suprimentos", "Suprimentos (cria, envia e vê todos)"], ["consulta", "Consulta (só vê todos)"], ["portaria", "Portaria (só Termos Portaria e agente)"], ["admin", "Administrador"]];
  const papelDe = (c) => (c.admin ? "admin" : c.staff ? "suprimentos" : c.consulta ? "consulta" : c.portaria ? "portaria" : "");
  const flags = (papel) => ({ staff: papel === "suprimentos" || papel === "admin", admin: papel === "admin", consulta: papel === "consulta", portaria: papel === "portaria" });

  TT.V.usuarios = async (p, q, el) => {
    TT.titulo("Usuários");
    el.innerHTML = h`<p class="ajuda" role="status" aria-live="polite">Carregando…</p>`.s;
    const eu = api().usuario();
    let lista;
    try { lista = await api().usuarios.listar(); } catch (e) {
      console.error(e);
      el.innerHTML = h`<div class="vazio" role="alert">Não foi possível carregar os usuários. <button type="button" class="link-btn" id="u-retry">Tentar de novo</button></div>`.s;
      $("#u-retry").addEventListener("click", () => TT.V.usuarios(p, q, el));
      return;
    }
    let busca = "", senha = null; // senha temporária: guardada aqui, sobrevive a qualquer re-render
    el.innerHTML = h`<div class="cabeca"><div><h1>Usuários</h1><p class="sub">Quem entra no app. Só administradores criam, alteram e apagam contas.</p></div></div>
      <div id="u-temp"></div>
      <div id="u-editor"></div>
      <section class="cartao" aria-labelledby="t-novo"><div class="cartao-cab c-cinza">${icone("i-pessoa")}<h2 id="t-novo">Novo usuário</h2></div><div class="cartao-corpo">
        <form id="form-u" novalidate><ul class="msgs" id="u-erro" role="alert" hidden></ul>
        <div class="campo"><label for="u-nome">Nome</label><input id="u-nome" name="nome" autocomplete="off" maxlength="80" placeholder="Ex.: Maria Souza…" required></div>
        <div class="campo"><label for="u-email">E-mail</label><input id="u-email" name="email" type="email" autocomplete="off" inputmode="email" spellcheck="false" placeholder="Ex.: pessoa@empresa.com.br…" required></div>
        <div class="campo"><label for="u-papel">Papel</label><select id="u-papel" name="papel" autocomplete="off" aria-describedby="ajuda-papel">${PAPEIS.slice(1).map(([v, r]) => h`<option value="${v}">${r}</option>`)}</select>
          <div class="ajuda" id="ajuda-papel">O sistema gera uma senha temporária e mostra uma vez. A pessoa troca no primeiro acesso.</div></div>
        <div class="acoes"><button class="btn btn-acao" id="u-criar">Criar usuário</button></div></form></div></section>
      <section class="cartao cartao-largo" aria-labelledby="t-lista"><div class="cartao-cab">${icone("i-pessoa")}<h2 id="t-lista">Usuários <span class="abas-n" id="u-n"></span></h2></div>
        <div class="cartao-corpo"><div class="busca-campo"><label class="so-leitor" for="u-busca">Buscar</label>${icone("i-busca")}<input id="u-busca" type="search" name="busca" autocomplete="off" spellcheck="false" placeholder="Buscar nome ou e-mail…"></div></div>
        <div class="tabela-rolagem" tabindex="0" role="region" aria-labelledby="t-lista" id="u-tabela"></div></section>`.s;

    const tempHtml = () => senha ? h`<section class="cartao" id="u-temp-card" tabindex="-1" aria-labelledby="t-temp"><div class="cartao-cab c-rosa">${icone("i-alvo")}<h2 id="t-temp">Senha temporária de ${senha.nome}</h2></div>
      <div class="cartao-corpo"><p>Aparece só agora. Anote e repasse para a pessoa por um canal seguro; ela troca a senha no primeiro acesso.</p>
      <div class="bloco-copiar"><p class="mono" translate="no">${senha.valor}</p><button type="button" class="btn btn-peq" data-copiar="${senha.valor}" aria-label="Copiar senha temporária de ${senha.nome}">Copiar</button></div>
      <p><button type="button" class="link-btn" id="u-temp-ok">Já anotei, fechar</button></p></div></section>` : "";
    const mostrarSenha = (nome, valor) => {
      senha = { nome, valor };
      $("#u-temp").innerHTML = tempHtml().s;
      TT.msg(`Senha temporária gerada para ${nome}.`);
      $("#u-temp-card").focus();
    };
    const tabela = (foco) => {
      const vis = lista.filter((c) => !busca || `${c.nome || ""} ${c.email}`.toLowerCase().includes(busca));
      $("#u-n").textContent = lista.length;
      $("#u-tabela").innerHTML = h`<table class="tabela-empilhada"><thead><tr><th scope="col">Nome</th><th scope="col">E-mail</th><th scope="col">Papel</th><th scope="col">Último acesso</th><th scope="col">Ações</th></tr></thead><tbody>
        ${vis.length ? vis.map((c) => h`<tr><td data-rotulo="Nome">${c.nome || "-"}</td><td data-rotulo="E-mail">${c.email}</td>
          <td data-rotulo="Papel"><select name="papel" autocomplete="off" data-papel="${c.id}" aria-label="Papel de ${c.email}" ${c.id === eu.id ? "disabled" : ""}>${PAPEIS.map(([v, r]) => h`<option value="${v}" ${v === papelDe(c) ? "selected" : ""}>${r.split(" (")[0]}</option>`)}</select></td>
          <td data-rotulo="Último acesso">${c.ultimo_acesso ? TT.u.dh(c.ultimo_acesso) : "-"}</td>
          <td data-rotulo="Ações"><div class="acoes-linha"><button type="button" class="link-btn" data-editar="${c.id}" aria-label="Editar ${c.email}">Editar</button><button type="button" class="link-btn" data-redef="${c.id}" aria-label="Redefinir senha de ${c.email}">Redefinir senha</button>
            ${c.id === eu.id ? "" : h`<button type="button" class="link-btn link-perigo" data-apagar="${c.id}" aria-label="Apagar conta de ${c.email}">Apagar conta</button>`}</div></td></tr>`)
          : h`<tr><td colspan="5" class="vazio">Nenhum usuário encontrado.</td></tr>`}</tbody></table>`.s;
      const alvo = foco && ($(foco) || $("#u-busca"));
      if (alvo) alvo.focus();
    };
    tabela();
    if (senha) $("#u-temp").innerHTML = tempHtml().s;

    const erro = (m) => { const e = $("#u-erro"); e.hidden = false; e.innerHTML = h`<li class="error">${m}</li>`.s; };
    $("#form-u").addEventListener("submit", TT.acao($("#u-criar"), async () => {
      $("#u-erro").hidden = true;
      const nome = $("#u-nome").value.trim(), email = $("#u-email").value.trim().toLowerCase();
      if (TT.mostrarErros([...(nome ? [] : [[$("#u-nome"), "Informe o nome."]]), ...(TT.u.emailValido(email) ? [] : [[$("#u-email"), "Digite um e-mail válido."]])], (l) => erro(l.join(" ")))) return;
      const r = await api().usuarios.criar({ email, nome, ...flags($("#u-papel").value) });
      lista = await api().usuarios.listar();
      $("#form-u").reset();
      tabela();
      mostrarSenha(nome, r.senha_temporaria || r.senha || "");
    }, (m, e) => erro(TT.erroAmigavel(e, { servidor: true }))));
    $("#u-busca").addEventListener("input", (e) => { busca = e.target.value.trim().toLowerCase(); tabela(); }); // troca só a tabela: formulário, senha e foco ficam

    el.onchange = async (e) => {
      const s = e.target.closest("[data-papel]");
      if (!s) return;
      const c = lista.find((x) => x.id === s.dataset.papel), seletor = `[data-papel="${c.id}"]`;
      s.disabled = true;
      try { await api().usuarios.alterar({ id: c.id, ...flags(s.value) }); Object.assign(c, flags(s.value)); TT.msg(`Acesso de ${c.email} atualizado.`); } catch (err) {
        console.error(err);
        TT.msg(err.codigo ? TT.erroAmigavel(err, { servidor: true }) : "Não foi possível alterar o acesso. Tente de novo.", "error");
      }
      tabela(seletor);
    };
    el.onclick = async (e) => {
      if (e.target.closest("#u-temp-ok")) { senha = null; $("#u-temp").innerHTML = ""; $("#u-busca").focus(); return; }
      const r = e.target.closest("[data-redef]"), a = e.target.closest("[data-apagar]"), ed = e.target.closest("[data-editar]");
      if (e.target.closest("#u-ed-fechar")) { $("#u-editor").innerHTML = ""; return; }
      if (ed) {
        const c = lista.find((x) => x.id === ed.dataset.editar);
        $("#u-editor").innerHTML = h`<section class="cartao" aria-labelledby="t-ed"><div class="cartao-cab c-azul">${icone("i-pessoa")}<h2 id="t-ed">Editar ${c.email}</h2></div><div class="cartao-corpo">
          <form id="form-ed" novalidate><ul class="msgs" id="u-ed-erro" role="alert" hidden></ul>
          <div class="campo"><label for="ed-nome">Nome</label><input id="ed-nome" name="nome" value="${c.nome || ""}" maxlength="80" autocomplete="off"></div>
          <div class="campo"><label for="ed-senha">Nova senha (opcional)</label><input id="ed-senha" name="senha" type="text" autocomplete="off" spellcheck="false" placeholder="Deixe em branco para manter…">
            <div class="ajuda">De 8 a 72 caracteres. O login é o mesmo do Controle de Saída: a senha muda nos dois.</div></div>
          <div class="acoes"><button class="btn btn-acao" id="ed-salvar">Salvar</button><button type="button" class="btn" id="u-ed-fechar">Fechar</button></div></form></div></section>`.s;
        $("#ed-nome").focus();
        const erroEd = (m) => { const u = $("#u-ed-erro"); u.hidden = false; u.innerHTML = h`<li class="error">${m}</li>`.s; };
        $("#form-ed").addEventListener("submit", TT.acao($("#ed-salvar"), async () => {
          $("#u-ed-erro").hidden = true;
          const nome = $("#ed-nome").value.trim(), nova = $("#ed-senha").value;
          if (!nome) return erroEd("Informe o nome.");
          if (nova && (nova.length < 8 || nova.length > 72)) return erroEd("A senha precisa ter de 8 a 72 caracteres.");
          await api().usuarios.alterar({ id: c.id, nome, ...(nova ? { senha: nova } : {}), ...flags(papelDe(c)) });
          c.nome = nome; tabela(); $("#u-editor").innerHTML = "";
          TT.msg(nova ? `${c.email} atualizado e senha alterada.` : `${c.email} atualizado.`);
        }, (m, e) => erroEd(TT.erroAmigavel(e, { servidor: true }))));
        return;
      }
      if (r) {
        const c = lista.find((x) => x.id === r.dataset.redef);
        if (!(await TT.dialogo({ titulo: "Redefinir a senha?", texto: `Gera uma senha temporária para ${c.email}. A senha atual deixa de valer.`, confirmar: "Redefinir", cancelar: "Cancelar" }))) return r.focus();
        r.disabled = true;
        try { const o = await api().usuarios.redefinirSenha(c.id); r.disabled = false; mostrarSenha(c.nome || c.email, o.senha_temporaria || o.senha || ""); } catch (err) {
          console.error(err); r.disabled = false; TT.msg(TT.erroAmigavel(err, { servidor: true }), "error"); r.focus();
        }
      } else if (a) {
        const c = lista.find((x) => x.id === a.dataset.apagar);
        const ok = await TT.dialogo({
          titulo: `Apagar a conta de ${c.email}?`, confirmar: "Apagar conta", cancelar: "Cancelar", perigo: true,
          texto: "Isto tira o acesso da pessoa ao app e não dá para desfazer.",
          lista: ["Se ela só usa este app e não tem histórico, o login é apagado de vez.",
            "Se também usa o Controle de Saída ou tem documentos e auditoria neste app, o login continua e só o acesso ao app é removido.",
            "Documentos e auditoria já registrados são preservados. Para apenas bloquear o acesso, mude o papel para “Sem acesso”."],
        });
        if (!ok) return a.focus();
        a.disabled = true;
        try {
          const o = await api().usuarios.excluir(c.id);
          // Atualiza a lista na hora, sem uma 2a chamada ao servidor (era metade da espera); confere em segundo plano.
          lista = o && o.modo === "acesso_removido" ? lista.map((u) => (u.id === c.id ? { ...u, staff: false, admin: false, consulta: false } : u)) : lista.filter((u) => u.id !== c.id);
          tabela("#u-busca");
          api().usuarios.listar().then((l) => { lista = l; tabela("#u-busca"); }).catch(() => {});
          if (o && o.modo === "acesso_removido") TT.msg(`Acesso de ${c.email} ao app removido. O login continua, porque a pessoa também usa o Controle de Saída ou tem histórico neste app.`, "info");
          else TT.msg(`Conta de ${c.email} apagada.`);
        } catch (err) {
          console.error(err);
          a.disabled = false;
          TT.msg(TT.erroAmigavel(err, { servidor: true }), "error");
          a.focus();
        }
      }
    };
  };
  // ---------- agente de e-mail (extensao do navegador) ----------
  const maisNova = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  // Grava os arquivos da extensao numa pasta escolhida pela pessoa (dispensa descompactar o zip).
  const PASTA_EXT = "assinaturas-extensao";
  const baixarExtensao = async (destino) => {
    const buscar = async (nome) => { const r = await fetch("extensao/" + nome, { cache: "no-store" }); if (!r.ok) throw new Error("não achei " + nome + " no site"); return r; };
    const { arquivos } = await (await buscar("versao.json")).json();
    // Baixa tudo antes de gravar, para nao deixar a pasta pela metade.
    const prontos = await Promise.all(arquivos.map(async (nome) => [nome, await (await buscar(nome)).arrayBuffer()]));
    const pasta = await destino.getDirectoryHandle(PASTA_EXT, { create: true });
    for (const [nome, dados] of prontos) { const w = await (await pasta.getFileHandle(nome, { create: true })).createWritable(); await w.write(dados); await w.close(); }
  };
  TT.V.agente = async (p, q, el) => {
    TT.titulo("Agente de e-mail");
    const raiz = document.documentElement;
    let pub = null;
    const edge = navigator.userAgent.includes("Edg/"), grava = !!window.showDirectoryPicker;
    const endereco = edge ? "edge://extensions" : "chrome://extensions";
    el.innerHTML = h`<div class="cabeca"><div><h1>Agente de e-mail</h1><p class="sub">Envia sozinho os e-mails do app (convites, lembretes e o documento assinado) pelo seu Outlook na web.</p></div></div>
      <section class="cartao cartao-largo" aria-labelledby="t-est"><div class="cartao-cab c-cinza">${icone("i-agente")}<h2 id="t-est">Estado da extensão</h2></div>
        <div class="cartao-corpo" id="a-estado" role="status" aria-live="polite"></div></section>
      <section class="cartao cartao-largo" aria-labelledby="t-inst"><div class="cartao-cab c-cinza">${icone("i-gerar")}<h2 id="t-inst">Instalação da extensão</h2></div><div class="cartao-corpo">
        <p class="ajuda" style="font-size:14px">Funciona no Edge e no Chrome. O navegador não permite instalar uma extensão com um clique fora da loja oficial, então são 4 passos, uma vez só.</p>
        <div class="acoes" style="margin:12px 0 16px"><a class="btn btn-acao" id="a-baixar" href="extensao/termos-extensao.zip" download="termos-extensao.zip">${grava ? "Instalar extensão" : "Baixar extensão"}</a><span class="ajuda" id="a-pub"></span></div>
        <p id="a-salva" role="status"></p>
        <ol class="lista-passos">
          <li>${grava ? h`Clique em <strong>Instalar extensão</strong> e escolha onde salvar, por exemplo a pasta Documentos. A pasta <span class="mono" translate="no">${PASTA_EXT}</span> é criada ali.` : h`Baixe e descompacte o arquivo numa pasta que só a extensão use.`} Não apague nem mova essa pasta depois: é nela que a extensão vive.</li>
          <li>Abra a página de extensões: <span class="mono" translate="no">${endereco}</span> <button type="button" class="btn btn-peq" data-copiar="${endereco}" aria-label="Copiar ${endereco}">Copiar</button> Cole no endereço do navegador.</li>
          <li>Ligue o <strong>Modo do desenvolvedor</strong> (${edge ? "no menu lateral" : "no canto superior direito"}).</li>
          <li>Clique em <strong>${edge ? "Carregar sem pacote" : "Carregar sem compactação"}</strong> e escolha a pasta do passo 1.</li>
        </ol></div></section>
      <section class="cartao cartao-largo" aria-labelledby="t-chave"><div class="cartao-cab c-cinza">${icone("i-alvo")}<h2 id="t-chave">Chave de ativação</h2></div><div class="cartao-corpo">
        <p>A chave liga a extensão à sua conta. Com a extensão instalada, ela vai sozinha para lá: não há nada para copiar. Gerar outra invalida a anterior.</p>
        <div class="acoes"><button class="btn" id="a-gerar">Gerar chave e ativar</button></div>
        <div id="a-chave" tabindex="-1"></div></div></section>
      <section class="cartao cartao-largo" aria-labelledby="t-como"><div class="cartao-cab c-cinza">${icone("i-ajuda")}<h2 id="t-como">Como funciona</h2></div><div class="cartao-corpo">
        <ul class="lista-passos">
          <li>Quando há e-mail na fila, a extensão abre o Outlook na web em segundo plano, escreve a mensagem, anexa o PDF quando precisa e envia. Os e-mails saem da <strong>sua</strong> caixa, em Itens Enviados.</li>
          <li>Precisa do navegador aberto e de você logado no Outlook na web (<span class="mono" translate="no">outlook.cloud.microsoft</span> ou <span class="mono" translate="no">outlook.office.com</span>). Com o navegador fechado, os e-mails esperam na fila e saem quando ele abrir.</li>
          <li>A fila é verificada a cada 30 segundos. Convites chegam em até um minuto.</li>
          <li>O ícone da extensão mostra <strong>↑</strong> quando há versão nova. Para a atualização ser automática, clique no ícone e autorize a pasta da extensão uma vez; depois de reiniciar o navegador, o Edge ou o Chrome pode pedir essa autorização de novo.</li>
          <li>Não usa mais o PowerShell, o Python nem o Outlook instalado no computador.</li>
        </ul></div></section>`.s;

    const estado = () => {
      const v = raiz.dataset.ttExt, nova = raiz.dataset.ttExtNova || (v && pub && maisNova(pub.versao, v) ? pub.versao : ""), chave = !!raiz.dataset.ttExtChave;
      const faixa = (cls, ic, txt) => h`<div class="faixa-res ${cls}" style="margin:0 0 8px">${icone(ic)}${txt}</div>`;
      const alvo = $("#a-estado"); if (!alvo) return;
      alvo.innerHTML = (!v ? faixa("faixa-aviso", "i-st-expirado", "Extensão não detectada neste navegador. Instale pelos passos abaixo ou, se já instalou, recarregue esta página.")
        : nova ? faixa("faixa-aviso", "i-st-expirado", `Extensão v${v} instalada. Versão ${nova} disponível: clique no ícone da extensão e em “Atualizar agora”.`)
        : faixa("faixa-ok", "i-st-assinado", `Extensão v${v} instalada e atualizada.`)).s
        + (v ? (chave ? faixa("faixa-ok", "i-st-assinado", "Chave ativada: o agente está ligado.") : faixa("faixa-aviso", "i-st-expirado", "Sem chave. Gere uma abaixo para ligar o agente.")).s : "");
    };
    estado();
    const ouvir = () => { if (!$("#a-estado")) return document.removeEventListener("tt-ext", ouvir); estado(); };
    document.addEventListener("tt-ext", ouvir);
    window.postMessage({ tipo: "tt-ping" }, location.origin); // a extensao pode ter carregado depois desta tela
    fetch("extensao/versao.json", { cache: "no-store" }).then((r) => r.json()).then((j) => { pub = j; $("#a-pub") && ($("#a-pub").textContent = `Versão ${j.versao}`); estado(); }).catch(() => {});

    let salvando = false;
    $("#a-baixar").addEventListener("click", async (ev) => {
      if (!grava) return; // navegador sem acesso a pastas: segue o download do zip
      ev.preventDefault();
      if (salvando) return;
      salvando = true;
      try {
        await baixarExtensao(await window.showDirectoryPicker({ id: "tt-instalar", mode: "readwrite", startIn: "documents" }));
        $("#a-salva").textContent = `Extensão salva na pasta ${PASTA_EXT}. Agora siga do passo 2.`;
      } catch (e) {
        if (e.name !== "AbortError") TT.msg("Não deu para salvar a extensão: " + e.message, "error");
      } finally { salvando = false; }
    });

    const b = $("#a-gerar");
    b.addEventListener("click", TT.acao(b, async () => {
      if (!(await TT.dialogo({ titulo: "Gerar nova chave?", texto: "A chave anterior deixa de valer. Quem usa a chave antiga (a extensão em outro computador, por exemplo) para de enviar até receber a nova.", confirmar: "Gerar nova chave", cancelar: "Cancelar" }))) return b.focus();
      const chave = await api().agente.gerarChave();
      // Entrega direta a extensao (app.js); sem resposta em 4 s, mostra a chave para colar no icone.
      const ativada = await new Promise((res) => {
        const t = setTimeout(() => { window.removeEventListener("message", f); res(false); }, 30000);
        const f = (e) => { if (e.source === window && e.data && e.data.tipo === "tt-chave-ok") { clearTimeout(t); window.removeEventListener("message", f); res(!!e.data.ok); } };
        window.addEventListener("message", f);
        window.postMessage({ tipo: "tt-chave", chave }, location.origin);
      });
      $("#a-chave").innerHTML = ativada
        ? h`<div class="faixa-res faixa-ok" style="margin-top:16px">${icone("i-st-assinado")}Chave gerada e ativada na extensão. Não precisa copiar nada.</div>`.s
        : h`<div class="faixa-res faixa-aviso" style="margin-top:16px">${icone("i-st-expirado")}Chave gerada, mas a extensão não respondeu. Ela aparece só agora.</div>
          <div class="bloco-copiar"><p class="mono" translate="no">${chave}</p><button type="button" class="btn btn-peq" data-copiar="${chave}" aria-label="Copiar a chave">Copiar</button></div>
          <p class="ajuda">Clique no ícone da extensão, cole a chave e toque em “Salvar e testar”.</p>`.s;
      TT.msg(ativada ? "Chave ativada na extensão." : "Nova chave gerada. A anterior deixou de valer.");
      $("#a-chave").focus();
    }, () => TT.msg("Não foi possível gerar a chave agora. Tente de novo.", "error")));
  };
})(window.TT);
