// Admin do Termos gerencia acesso (padrao da function `usuarios` do controle-saida-mi, sem toca-la).
// Login = e-mail+senha em auth.users (compartilhado). Acoes: listar, criar, redefinir_senha, alterar. Ver supabase/API.md.
import { Erro, ipDe, ler, servir } from "../_shared/util.ts";
import { decidirExclusao, senhaTemporaria, validarAlteracao } from "../_shared/regras.ts";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

const traduzir = (m: string) =>
  /already (been )?registered|already exists/i.test(m) ? "Ja existe um usuario com este e-mail." : /invalid.*email/i.test(m) ? "E-mail invalido." : m;

servir(async (req, c, db) => {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await db.auth.getUser(jwt);
  if (!user) throw new Erro(401, "nao_autenticado", "Sessao expirada. Faca login de novo.");
  const eu = ler(await db.from("perfis_termos").select("staff, admin").eq("id", user.id).maybeSingle());
  if (!eu?.staff || !eu?.admin) throw new Erro(403, "sem_permissao", "So o administrador pode gerenciar usuarios.");
  const ip = ipDe(req);
  const audit = async (evento: string, detalhe: Record<string, unknown>) =>
    ler(await db.rpc("registrar_auditoria", { p_doc: null, p_ator: user.email ?? user.id, p_evento: evento, p_detalhe: detalhe, p_ip: ip }));
  const acessos = async () => ler(await db.from("perfis_termos").select("id, staff, admin")) as { id: string; staff: boolean; admin: boolean }[];
  // admin implica staff; consulta e exclusivo de staff (Admin=admin+staff, Suprimentos=staff, Consulta=consulta, Sem acesso=nada)
  const flags = () => { const admin = c.admin === true, staff = admin || c.staff === true; const consulta = !staff && c.consulta === true; return { staff, admin, consulta, portaria: !staff && !consulta && c.portaria === true }; };
  // login compartilhado: nunca troca a senha de quem existe em public.perfis (controle-saida); erro de leitura aborta
  const barrarControle = async (id: string) => {
    const ctl = await db.schema("public").from("perfis").select("id").eq("id", id).maybeSingle();
    if (ctl.error) throw new Erro(500, "db", `Nao foi possivel ler public.perfis: ${ctl.error.message}`);
    if (ctl.data) throw new Erro(403, "usuario_do_controle", "Este usuario tambem usa o controle de saida: a senha so pode ser trocada la.");
  };
  const listaAuth = async () => {
    const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 }); // shortcut: 1000 logins; paginar se passar
    if (error) throw new Erro(500, "auth", error.message);
    return data.users;
  };

  switch (c.acao) {
    case "listar": {
      const perfis = new Map(ler(await db.from("perfis_termos").select("id, nome, staff, admin, consulta, portaria")).map((p: any) => [p.id, p]));
      const usuarios = (await listaAuth()).map((u: any) => {
        const p: any = perfis.get(u.id);
        return {
          id: u.id, email: u.email, nome: p?.nome || u.user_metadata?.nome || "", staff: !!p?.staff, admin: !!p?.admin, consulta: !!p?.consulta && !p?.staff, portaria: !!p?.portaria && !p?.staff && !p?.consulta,
          ultimo_acesso: u.last_sign_in_at ?? null, eu: u.id === user.id,
        };
      }).sort((a: any, b: any) => (a.nome || a.email || "").localeCompare(b.nome || b.email || "", "pt-BR"));
      return { ok: true, usuarios };
    }

    case "criar": {
      const email = texto(c.email).toLowerCase(), nome = texto(c.nome), f = flags();
      if (!EMAIL.test(email)) throw new Erro(400, "email_invalido", "E-mail invalido.");
      if (!nome || nome.length > 80) throw new Erro(400, "nome_invalido", "Informe o nome (ate 80 caracteres).");
      const existente = (await listaAuth()).find((u: any) => u.email?.toLowerCase() === email);
      let id: string, senha: string | null = null;
      if (existente) { // login do controle (ou ja criado): NAO mexe na senha nem nos metadados
        id = existente.id;
      } else {
        senha = senhaTemporaria();
        const { data, error } = await db.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome, trocar_senha: true } });
        if (error || !data?.user) throw new Erro(400, "auth", traduzir(error?.message ?? "Falha ao criar usuario."));
        id = data.user.id;
      }
      const { error } = await db.from("perfis_termos").upsert({ id, nome, ...f });
      if (error) {
        if (!existente) await db.auth.admin.deleteUser(id); // nao deixa login orfao
        throw new Erro(500, "db", `Usuario nao criado: ${error.message}`);
      }
      await audit("usuario_criado", { id, email, ...f, existente: !!existente });
      return { ok: true, id, existente: !!existente, senha_temporaria: senha }; // senha so aqui, uma vez
    }

    case "redefinir_senha": {
      const id = texto(c.id);
      if (!id) throw new Erro(400, "id_obrigatorio", "Usuario nao informado.");
      await barrarControle(id);
      const senha = senhaTemporaria();
      const { error } = await db.auth.admin.updateUserById(id, { password: senha, user_metadata: { trocar_senha: true } });
      if (error) throw new Erro(400, "auth", traduzir(error.message));
      await audit("usuario_alterado", { id, senha_redefinida: true });
      return { ok: true, senha_temporaria: senha };
    }

    case "alterar": {
      const id = texto(c.id), f = flags();
      if (!id) throw new Erro(400, "id_obrigatorio", "Usuario nao informado.");
      const erro = validarAlteracao(user.id, id, f, await acessos());
      if (erro) throw new Erro(400, erro, erro === "proprio_admin" ? "Voce nao pode tirar o seu proprio acesso de administrador." : "Nao e possivel remover o ultimo administrador.");
      const { data: au, error: ea } = await db.auth.admin.getUserById(id);
      if (ea || !au?.user) throw new Erro(404, "usuario_nao_encontrado", "Usuario nao encontrado.");
      const nome = texto(c.nome) || au.user.user_metadata?.nome || au.user.email;
      if (nome.length > 80) throw new Erro(400, "nome_invalido", "Nome com ate 80 caracteres.");
      const senha = typeof c.senha === "string" ? c.senha : ""; // opcional: define a senha escolhida (o login e compartilhado com o controle-saida)
      if (senha && (senha.length < 8 || senha.length > 72)) throw new Erro(400, "senha_invalida", "A senha precisa ter de 8 a 72 caracteres.");
      if (senha) await barrarControle(id);
      const { error } = await db.from("perfis_termos").upsert({ id, nome, ...f });
      if (error) throw new Erro(500, "db", error.message);
      if (senha) {
        const { error: es } = await db.auth.admin.updateUserById(id, { password: senha });
        if (es) throw new Erro(400, "auth", traduzir(es.message));
      }
      await audit("usuario_alterado", { id, email: au.user.email, ...f, nome, senha_redefinida: !!senha });
      return { ok: true };
    }

    case "excluir": {
      const id = texto(c.id);
      if (!id) throw new Erro(400, "id_obrigatorio", "Usuario nao informado.");
      const { data: au, error: ea } = await db.auth.admin.getUserById(id);
      if (ea || !au?.user) throw new Erro(404, "usuario_nao_encontrado", "Usuario nao encontrado.");
      const email = au.user.email ?? id;
      // leitura (so select) em public.perfis do controle: erro de leitura aborta, nunca assume "nao usa"
      const ctl = await db.schema("public").from("perfis").select("id").eq("id", id).maybeSingle();
      if (ctl.error) throw new Erro(500, "db", `Nao foi possivel ler public.perfis: ${ctl.error.message}`);
      const tem = async (tabela: string, col: string, vals: string[]) => {
        const r = await db.from(tabela).select("id", { head: true, count: "exact" }).in(col, vals);
        if (r.error) throw new Erro(500, "db", r.error.message);
        return (r.count ?? 0) > 0;
      };
      const temHistorico = (await Promise.all([tem("documentos", "dono", [id]), tem("lotes", "dono", [id]), tem("fila_email", "dono", [id]), tem("auditoria", "ator", [id, email])])).some(Boolean);
      const r = decidirExclusao(user.id, id, { usaControle: !!ctl.data, temHistorico }, await acessos());
      if ("erro" in r) throw new Erro(400, r.erro, r.erro === "proprio_admin" ? "Voce nao pode excluir o seu proprio acesso." : "Nao e possivel remover o ultimo administrador.");
      if (r.modo === "apagado") {
        const { error } = await db.auth.admin.deleteUser(id); // perfis_termos/agentes saem em cascata; nada imutavel referencia o usuario
        if (error) throw new Erro(400, "auth", error.message);
      } else {
        ler(await db.from("perfis_termos").update({ staff: false, admin: false, consulta: false, portaria: false }).eq("id", id));
      }
      await audit("usuario_excluido", { id, email, modo: r.modo, motivo: r.motivo ?? null });
      return { ok: true, modo: r.modo, motivo: r.motivo ?? null };
    }

    default:
      throw new Erro(400, "acao_invalida");
  }
});
