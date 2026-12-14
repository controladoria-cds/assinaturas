// Camada de dados: Supabase real, ou TT.mock com ?mock=1. As views só falam com TT.api.
window.TT = window.TT || {};
(function (TT) {
  TT.MOCK = /[?&]mock=1\b/.test(location.search);
  if (TT.MOCK) { TT.api = TT.mock.criar(); return; }

  const c = TT.config;
  const configurado = c.SUPABASE_URL && !/SEU-PROJETO/.test(c.SUPABASE_URL) && !/SUA-ANON/.test(c.SUPABASE_ANON_KEY);
  const sb = configurado
    ? supabase.createClient(c.SUPABASE_URL, c.SUPABASE_ANON_KEY, { db: { schema: "termos" }, auth: { detectSessionInUrl: false, persistSession: true } })
    : null;
  const ok = (r) => { if (r.error) throw new Error(r.error.message || String(r.error)); return r.data; };
  const exige = () => { if (!sb) throw new Error("Supabase não configurado: edite js/config.js (ou config.local.js)."); return sb; };
  let usuario = null;

  // Sessão + perfil. Erro ao ler o perfil NÃO é engolido: vira usuario.erroPerfil (a tela de entrar mostra).
  async function init() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    const u = data.session && data.session.user;
    if (!u) return (usuario = null);
    const r = await sb.from("perfis_termos").select("*").eq("id", u.id).maybeSingle();
    if (r.error) console.error("perfis_termos:", r.error);
    const p = r.data || {};
    return (usuario = {
      id: u.id, email: u.email, nome: p.nome || u.email, staff: !!p.staff, admin: !!p.admin, consulta: !!p.consulta && !p.staff, portaria: !!p.portaria && !p.staff && !p.consulta, // consulta: so le; entra = staff ou consulta
      acesso: !!p.staff || !!p.consulta || !!p.portaria,
      trocar: !!(u.user_metadata && u.user_metadata.trocar_senha), // senha provisória: troca obrigatória
      erroPerfil: r.error ? r.error.message || String(r.error) : "", semPerfil: !r.error && !r.data,
    });
  }
  const msgLogin = (e) => {
    const m = String((e && e.message) || "");
    if (/invalid login|invalid credentials/i.test(m)) return "E-mail ou senha incorretos.";
    if (/not confirmed/i.test(m)) return "Este e-mail ainda não foi confirmado. Fale com o administrador.";
    if (/rate limit|too many|429/i.test(m) || (e && e.status === 429)) return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
    if (/fetch|network|failed/i.test(m)) return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    return "Não foi possível entrar agora. Tente de novo.";
  };

  TT.api = {
    configurado, init,
    usuario: () => usuario,
    entrar: async (email, senha) => {
      const r = await exige().auth.signInWithPassword({ email: String(email).trim(), password: senha });
      if (r.error) { console.error(r.error); throw TT.Local(msgLogin(r.error)); }
    },
    trocarSenha: async (senha) => { ok(await exige().auth.updateUser({ password: senha, data: { trocar_senha: false } })); },
    // Gestão de logins (só admin) pela Edge Function termos_usuarios.
    usuarios: {
      listar: async () => ((await TT.api.fn("termos_usuarios", { acao: "listar" })).usuarios || []).filter((u) => u.staff || u.admin || u.consulta || u.portaria), // so quem tem acesso ao app; os demais logins sao do controle-saida (re-adicionar: "Novo usuario" com o e-mail)
      criar: (d) => TT.api.fn("termos_usuarios", { acao: "criar", ...d }),
      redefinirSenha: (id) => TT.api.fn("termos_usuarios", { acao: "redefinir_senha", id }),
      excluir: (id) => TT.api.fn("termos_usuarios", { acao: "excluir", id }),
      alterar: (d) => TT.api.fn("termos_usuarios", { acao: "alterar", ...d }),
    },
    sair: async () => { if (sb) await sb.auth.signOut({ scope: "local" }); usuario = null; },

    // Edge Functions: corpo JSON {acao, ...}; erros chegam como {erro: codigo, mensagem}.
    async fn(nome, corpo) {
      const { data, error } = await exige().functions.invoke(nome, { body: corpo });
      if (error) {
        let msg = error.message, codigo = "";
        try { const j = await error.context.json(); msg = j.mensagem || j.erro || j.error || msg; codigo = j.erro || ""; } catch (_) { /* sem corpo */ }
        throw Object.assign(new Error(msg), { codigo });
      }
      if (data && data.erro) throw Object.assign(new Error(data.mensagem || data.erro), { codigo: data.erro });
      return data;
    },

    docs: {
      listar: async () => ok(await exige().from("documentos").select("id,titulo,status,prazo,tags,criado_em,ordem,signatarios(id,estado)").order("criado_em", { ascending: false })),
      async obter(id) {
        const doc = ok(await exige().from("documentos").select("*, signatarios(id,ordem,nome,cpf,email,pagina,x,y,w,h,estado,convidado_em)").eq("id", id).single());
        const eventos = ok(await sb.from("auditoria").select("evento,ator,detalhe,ip,criado_em").eq("documento_id", id).order("criado_em", { ascending: false }));
        doc.signatarios.sort((a, b) => a.ordem - b.ordem);
        return { doc, sigs: doc.signatarios, eventos };
      },
      async criar(d) {
        const s = exige();
        const id = crypto.randomUUID();
        const dono = usuario.id;
        const buf = await d.arquivo.arrayBuffer();
        const path = `${dono}/${id}.pdf`;
        ok(await s.storage.from(c.BUCKET).upload(path, buf, { contentType: "application/pdf" }));
        try {
          ok(await s.from("documentos").insert({
            id, dono, titulo: d.titulo, arquivo_path: path, hash_sha256: await TT.u.sha256(buf), tamanho: buf.byteLength,
            ordem: d.ordem, prazo: d.prazo || null, tags: d.tags, enviar_para: d.enviar_para, status: "rascunho",
            modelo_id: d.modelo_id || null, lote_id: d.lote_id || null,
          }));
          ok(await s.from("signatarios").insert(d.sigs.map((g, i) => ({
            documento_id: id, ordem: i + 1, nome: g.nome, cpf: g.cpf || null, email: g.email,
            pagina: g.pagina ?? null, x: g.x ?? null, y: g.y ?? null, ...(g.w ? { w: g.w, h: g.h } : {}), estado: "aguardando",
          }))));
        } catch (e) {
          await s.storage.from(c.BUCKET).remove([path]);
          await s.from("documentos").delete().eq("id", id);
          throw e;
        }
        return id;
      },
      async salvarPosicoes(id, pos) {
        for (const p of pos) {
          const r = ok(await exige().from("signatarios").update({ pagina: p.pagina, x: p.x, y: p.y, ...(p.w ? { w: p.w, h: p.h } : {}) }).eq("id", p.id).eq("documento_id", id).select("id"));
          if (!r.length) throw new Error("Não foi possível salvar a posição (sem permissão ou signatário não encontrado).");
        }
      },
      // Signatários que assinaram do mesmo IP do dono; falha silenciosa (RPC opcional).
      async ipCoincide(id) {
        try { return ok(await exige().rpc("ip_coincide_dono", { p_documento: id })).map((r) => r.signatario_id); } catch (_) { return []; }
      },
      baixar: async (path) => ok(await exige().storage.from(c.BUCKET).download(path)),
    },

    modelos: {
      listar: async () => ok(await exige().from("modelos_termo").select("*").order("nome").order("versao", { ascending: false })),
      async criar({ nome, corpo }) {
        const s = exige();
        const ult = ok(await s.from("modelos_termo").select("versao").eq("nome", nome).order("versao", { ascending: false }).limit(1));
        const versao = (ult[0] ? ult[0].versao : 0) + 1;
        return ok(await s.from("modelos_termo").insert({ nome, versao, corpo, hash: await TT.u.sha256Txt(corpo), ativo: true }).select("versao").single()).versao;
      },
    },
    auditoria: {
      async listar(evento) {
        let q = exige().from("auditoria").select("id,documento_id,ator,evento,ip,criado_em").order("criado_em", { ascending: false }).limit(300);
        if (evento) q = q.eq("evento", evento);
        const logs = ok(await q);
        const ids = [...new Set(logs.map((l) => l.documento_id).filter(Boolean))];
        const tit = ids.length ? Object.fromEntries(ok(await sb.from("documentos").select("id,titulo").in("id", ids)).map((d) => [d.id, d.titulo])) : {};
        return logs.map((l) => ({ ...l, documentos: l.documento_id && tit[l.documento_id] ? { titulo: tit[l.documento_id] } : null }));
      },
    },
    // Chave do agente local de e-mail: gerar invalida a anterior; o texto (tt_...) aparece uma vez.
    agente: {
      gerarChave: async () => ok(await exige().rpc("gerar_chave_agente")),
      // e-mails parados ha mais de 10 min (sem envio nem erro) e com erro nas ultimas 24 h; RLS: so os do proprio usuario (admin ve todos)
      async filaStatus() {
        const q = () => exige().from("fila_email").select("id", { count: "exact", head: true });
        const [p, e] = await Promise.all([
          q().is("enviado_em", null).is("erro", null).lt("criado_em", new Date(Date.now() - 10 * 60e3).toISOString()),
          q().not("erro", "is", null).is("enviado_em", null).gte("criado_em", new Date(Date.now() - 24 * 3600e3).toISOString()),
        ]);
        return { paradas: p.count || 0, erros: e.count || 0 };
      },
    },
    lotes: { criar: async ({ modelo_id, titulo }) => { const id = crypto.randomUUID(); ok(await exige().from("lotes").insert({ id, dono: usuario.id, modelo_id, titulo })); return id; } },
  };
})(window.TT);
