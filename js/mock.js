// Camada falsa em memória para ?mock=1 (sem Supabase). Mesma interface de TT.api. Código OTP: 123456. Token de demo: demo
window.TT = window.TT || {};
TT.mock = {
  criar() {
    const agora = Date.now();
    const iso = (dias) => new Date(agora - dias * 864e5).toISOString();
    const uid = () => crypto.randomUUID();
    const S = (nome, estado, o = 1) => ({ id: uid(), ordem: o, nome, cpf: null, email: nome.split(" ")[0].toLowerCase() + "@exemplo.com.br", pagina: 1, x: 100, y: 120, estado, convidado_em: iso(2) });
    const D = (titulo, status, sigs, dias, extra = {}) => ({
      id: uid(), dono: "u1", titulo, status, ordem: "sequencial", prazo: new Date(agora + 7 * 864e5).toISOString().slice(0, 10), tags: ["RH"], enviar_para: [],
      codigo_verificacao: "K7Q2" + Math.random().toString(36).slice(2, 6).toUpperCase(), criado_em: iso(dias), arquivo_path: "u1/" + titulo + ".pdf", pdf_final_path: null, signatarios: sigs, ...extra,
    });
    const docs = [
      D("Termo NR-35 Turma A", "pendente", [S("Ana Souza", "assinado"), S("Bruno Lima", "liberado", 2), S("Carla Dias", "aguardando", 3)], 1, { tags: ["NR-35", "Turma A"] }),
      D("Termo de Integração - Maio", "pendente", [S("Diego Pires", "liberado")], 2),
      D("Termo Empilhadeira", "rascunho", [S("Elisa Matos", "aguardando")], 0, { tags: ["Logística"] }),
      D("Termo LGPD 2026", "concluido", [S("Fábio Reis", "assinado"), S("Gabi Neri", "assinado", 2)], 9, { pdf_final_path: "u1/final.pdf" }),
      D("Termo EPI", "recusado", [S("Hugo Alves", "recusado")], 5),
      D("Termo Brigada", "cancelado", [S("Iara Cruz", "aguardando")], 12),
      D("Termo CIPA", "expirado", [S("Jonas Reis", "aguardando")], 30),
    ];
    const eventos = {};
    for (const d of docs) eventos[d.id] = [
      { evento: "documento_criado", ator: "Usuário Demo", ip: "10.0.0.5", criado_em: d.criado_em, detalhe: {} },
      ...(d.status !== "rascunho" ? [{ evento: "documento_enviado", ator: "Usuário Demo", ip: "10.0.0.5", criado_em: d.criado_em, detalhe: {} }] : []),
      ...(d.status === "recusado" ? [{ evento: "recusado", ator: "Hugo Alves", ip: "200.1.1.9", criado_em: d.criado_em, detalhe: { motivo: "Dados incorretos" } }] : []),
    ].reverse();
    const modelos = [
      { id: uid(), nome: "Termo de treinamento", versao: 2, corpo: "Eu, {{nome}}, CPF {{cpf}}, declaro ter participado do treinamento {{treinamento}} em {{data}}.\n\nCompreendo as orientações recebidas e me comprometo a segui-las.", hash: "ab12", ativo: true, criado_em: iso(3) },
      { id: uid(), nome: "Termo de treinamento", versao: 1, corpo: "Declaro ter participado do treinamento {{treinamento}}.", hash: "cd34", ativo: true, criado_em: iso(30) },
    ];
    const audit = docs.flatMap((d) => eventos[d.id].map((e) => ({ id: uid(), documento_id: d.id, ...e, documentos: { titulo: d.titulo } })));
    const arquivos = {};
    const tokens = {};
    const demo = docs[1].signatarios[0];
    tokens.demo = { doc: docs[1], sig: demo, abriu: false, otp: false };
    const pdf = async (t) => new Blob([await TT.pdf.texto(t, "Documento de demonstração.\n\nEste PDF é falso e serve só para testar a tela.\n\n" + "Lorem ipsum dolor sit amet. ".repeat(40))], { type: "application/pdf" });
    const atraso = (v) => new Promise((r) => setTimeout(() => r(v), 120));
    const contas = [
      { id: "u1", email: "demo@exemplo.com.br", nome: "Usuário Demo", staff: true, admin: true },
      { id: "u2", email: "ana@exemplo.com.br", nome: "Ana RH", staff: true, admin: false },
      { id: "u4", email: "consulta@exemplo.com.br", nome: "Carla Consulta", staff: false, admin: false, consulta: true },
      { id: "u3", email: "novo@exemplo.com.br", nome: "Pessoa Nova", staff: false, admin: false },
    ];
    let u = null;
    try { if (sessionStorage.getItem("tt_mock_user") === "2") u = { id: "u4", nome: "Carla Consulta", email: "consulta@exemplo.com.br", staff: false, admin: false, consulta: true, acesso: true }; else if (sessionStorage.getItem("tt_mock_user")) u = { id: "u1", nome: "Usuário Demo", email: "demo@exemplo.com.br", staff: true, admin: true, acesso: true, trocar: /[?&]trocar=1/.test(location.search) }; } catch (_) { /* sem storage */ }
    const sigPorToken = (t) => tokens[t] || null;
    const resumo = (d) => ({ id: d.id, titulo: d.titulo, status: d.status, prazo: d.prazo, tags: d.tags, criado_em: d.criado_em, ordem: d.ordem, signatarios: d.signatarios.map((s) => ({ id: s.id, estado: s.estado })) });

    return {
      configurado: true,
      init: async () => u,
      usuario: () => u,
      entrar: async (email, senha) => {
        if (!senha || /errad/.test(email)) throw TT.Local("E-mail ou senha incorretos.");
        u = /^portaria@/.test(email) ? { id: "u5", nome: "Portaria", email, staff: false, admin: false, consulta: false, portaria: true, acesso: true } : /^consulta@/.test(email) ? { id: "u4", nome: "Carla Consulta", email, staff: false, admin: false, consulta: true, acesso: true } : { id: "u1", nome: "Usuário Demo", email, staff: true, admin: true, acesso: true, trocar: /[?&]trocar=1/.test(location.search) }; try { sessionStorage.setItem("tt_mock_user", /^consulta@/.test(email) ? "2" : "1"); } catch (_) { /* sem storage */ } },
      trocarSenha: async (s) => { if (u) u.trocar = false; try { sessionStorage.setItem("tt_mock_trocou", "1"); } catch (_) { /* sem storage */ } },
      usuarios: {
        listar: async () => atraso(contas.map((c) => ({ ...c }))),
        async criar(d) { const c = { id: uid(), email: d.email, nome: d.nome, staff: !!d.staff, admin: !!d.admin, consulta: !!d.consulta }; contas.push(c); return atraso({ ok: true, usuario: c, senha_temporaria: "Tmp-" + uid().slice(0, 8) }); },
        async excluir(id) {
          if (id === "u1") throw Object.assign(new Error("proprio_admin"), { codigo: "proprio_admin" });
          if (id === "u2") return atraso({ ok: true, modo: "acesso_removido", motivo: "usado_em_outro_sistema" });
          contas.splice(contas.findIndex((c) => c.id === id), 1);
          return atraso({ ok: true, modo: "apagado" });
        },
        redefinirSenha: async () => atraso({ ok: true, senha_temporaria: "Tmp-" + uid().slice(0, 8) }),
        async alterar(d) { Object.assign(contas.find((c) => c.id === d.id), { staff: !!d.staff, admin: !!d.admin, consulta: !!d.consulta }, d.nome ? { nome: d.nome } : {}); return atraso({ ok: true }); },
      },
      sair: async () => { u = null; try { sessionStorage.removeItem("tt_mock_user"); } catch (_) { /* sem storage */ } },

      async fn(nome, b) {
        await atraso();
        const erro = (codigo, msg) => { throw Object.assign(new Error(msg || codigo), { codigo }); };
        if (nome === "enviar") {
          const d = docs.find((x) => x.id === b.documento_id);
          if (b.acao === "lembrar") return { ok: true, enviados: d.signatarios.filter((s) => s.estado === "liberado").length };
          if (b.acao === "cancelar") { d.status = "cancelado"; return { ok: true }; }
          if (b.acao === "reenviar") return { ok: true };
          if (b.acao === "editar_signatario") {
            const s = d.signatarios.find((x) => x.id === b.signatario_id);
            if (!s || ["assinado", "recusado"].includes(s.estado)) erro("signatario_final", "Quem ja assinou ou recusou nao pode ser alterado.");
            const mudou = String(b.email).toLowerCase() !== String(s.email).toLowerCase();
            Object.assign(s, { nome: b.nome, email: b.email, cpf: b.cpf || null });
            return { ok: true, reenviado: d.status === "pendente" && s.estado === "liberado" && mudou };
          }
          d.status = "pendente";
          d.signatarios.forEach((s, i) => { s.estado = d.ordem === "sequencial" && i > 0 ? "aguardando" : "liberado"; });
          eventos[d.id].unshift({ evento: "enviado", ator: "demo", ip: "10.0.0.5", criado_em: new Date().toISOString(), detalhe: {} });
          return { ok: true, links: d.signatarios.map((s) => { const token = uid().replace(/-/g, ""); tokens[token] = { doc: d, sig: s }; return { signatario_id: s.id, nome: s.nome, email: s.email, link: TT.u.linkAssinar(token) }; }) };
        }
        if (nome === "verificar") {
          if (b.acao === "validar_hash") return /^0/.test(b.sha256) ? { encontrado: true, tipo: "original", documento: { titulo: docs[0].titulo, status: docs[0].status, codigo_verificacao: docs[0].codigo_verificacao } } : { encontrado: false };
          const d = docs.find((x) => x.codigo_verificacao === String(b.codigo).toUpperCase() && x.status !== "rascunho");
          if (!d) erro("nao_encontrado", "Codigo nao encontrado.");
          return { ok: true, documento: { titulo: d.titulo, status: d.status, hash_sha256: "9f2c".repeat(16), criado_em: d.criado_em }, signatarios: d.signatarios.map((s) => ({ nome: s.nome, estado: s.estado, assinado_em: s.estado === "assinado" ? iso(1) : null })) };
        }
        if (nome === "assinar") {
          const t = sigPorToken(b.token);
          if (!t) erro("link_invalido", "Link invalido.");
          const { doc, sig } = t;
          const motivo = doc.status !== "pendente" ? "documento_" + doc.status : sig.estado === "assinado" ? "ja_assinou" : sig.estado === "recusado" ? "ja_recusou" : sig.estado !== "liberado" ? "aguardando_vez" : null;
          if (b.acao === "abrir") {
            arquivos[b.token] = arquivos[b.token] || URL.createObjectURL(await pdf(doc.titulo));
            return { ok: true, pode_assinar: !motivo, motivo, documento: { id: doc.id, titulo: doc.titulo, status: doc.status, prazo: doc.prazo, codigo_verificacao: doc.codigo_verificacao },
              signatario: { nome: sig.nome, email_mascarado: sig.email.replace(/^(.).*(@.*)$/, "$1***$2"), cpf_mascarado: null, estado: sig.estado },
              caixa: { pagina: sig.pagina, x: sig.x, y: sig.y, w: 166, h: 41 }, pdf_url: motivo === "aguardando_vez" || doc.status === "cancelado" ? null : arquivos[b.token], pdf_final_url: null };
          }
          if (motivo) erro(motivo, "Este documento nao pode ser assinado agora.");
          if (b.acao === "confirmar_assinatura") {
            if (String(b.email || "").trim().toLowerCase() !== sig.email.toLowerCase()) erro("email_errado", "O e-mail digitado nao confere com o do convite.");
            sig.estado = "assinado";
            const prox = doc.signatarios.find((s) => s.estado === "aguardando");
            if (prox && doc.ordem === "sequencial") prox.estado = "liberado";
            const concluido = doc.signatarios.every((s) => s.estado === "assinado");
            if (concluido) doc.status = "concluido";
            return { ok: true, concluido, pdf_final_gerado: concluido, codigo_verificacao: doc.codigo_verificacao };
          }
          if (b.acao === "recusar") {
            if (!String(b.motivo || "").trim()) erro("motivo_obrigatorio", "Informe o motivo da recusa.");
            if (String(b.email || "").trim().toLowerCase() !== sig.email.toLowerCase()) erro("email_errado", "O e-mail digitado nao confere com o do convite.");
            sig.estado = "recusado"; doc.status = "recusado"; return { ok: true };
          }
        }
        erro("acao_invalida", "Função desconhecida no mock: " + nome);
      },

      docs: {
        listar: async () => atraso(docs.map(resumo)),
        async obter(id) {
          const doc = docs.find((d) => d.id === id);
          if (!doc) throw new Error("Documento não encontrado.");
          return atraso({ doc, sigs: doc.signatarios, eventos: eventos[id] });
        },
        async criar(d) {
          const id = uid();
          const doc = D(d.titulo, "rascunho", [], 0, { id, ordem: d.ordem, prazo: d.prazo || null, tags: d.tags, enviar_para: d.enviar_para, lote_id: d.lote_id || null });
          doc.signatarios = d.sigs.map((g, i) => ({ id: uid(), ordem: i + 1, nome: g.nome, cpf: g.cpf || null, email: g.email, pagina: g.pagina ?? null, x: g.x ?? null, y: g.y ?? null, estado: "aguardando" }));
          arquivos[doc.arquivo_path] = d.arquivo;
          docs.unshift(doc);
          eventos[id] = [{ evento: "documento_criado", ator: "Usuário Demo", ip: "10.0.0.5", criado_em: new Date().toISOString(), detalhe: {} }];
          return atraso(id);
        },
        async salvarPosicoes(id, pos) {
          const d = docs.find((x) => x.id === id);
          for (const p of pos) Object.assign(d.signatarios.find((s) => s.id === p.id), { pagina: p.pagina, x: p.x, y: p.y });
          return atraso();
        },
        async ipCoincide(id) { // ?mock=1&ipdono=1 simula coincidência
          const d = docs.find((x) => x.id === id);
          return /[?&]ipdono=1/.test(location.search) && d ? d.signatarios.filter((s) => s.estado === "assinado").map((s) => s.id) : [];
        },
        async baixar(path) { return arquivos[path] instanceof Blob ? arquivos[path] : pdf(path.split("/").pop().replace(/\.pdf$/, "")); },
      },
      modelos: {
        listar: async () => atraso(modelos.slice()),
        async criar({ nome, corpo }) {
          const versao = Math.max(0, ...modelos.filter((m) => m.nome === nome).map((m) => m.versao)) + 1;
          modelos.unshift({ id: uid(), nome, versao, corpo, hash: (await TT.u.sha256Txt(corpo)).slice(0, 12), ativo: true, criado_em: new Date().toISOString() });
          return atraso(versao);
        },
      },
      auditoria: { listar: async (ev) => atraso(audit.filter((a) => !ev || a.evento === ev)) },
      agente: { filaStatus: async () => ({ paradas: 0, erros: 0 }), gerarChave: async () => atraso("tt_" + uid().replace(/-/g, "") + uid().slice(0, 8)) },
      lotes: { criar: async () => atraso(uid()) },
    };
  },
};
