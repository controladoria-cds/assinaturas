// Staff (verify_jwt=true no gateway + checagem de perfil aqui). Acoes: enviar (padrao), lembrar, cancelar, refinalizar, editar_signatario, reenviar.
import { baixar, cfg, enviarConvite, Erro, ipDe, ler, linkSite, servir } from "../_shared/util.ts";
import { finalizarDocumento } from "../_shared/finalizar.ts";
import { cpfValido, prazoVencido, sha256hex, tokenSignatario } from "../_shared/regras.ts";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

servir(async (req, c, db) => {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
  const { data: { user } } = await db.auth.getUser(jwt);
  if (!user) throw new Erro(401, "nao_autenticado");
  const perfil = ler(await db.from("perfis_termos").select("staff, admin, portaria, github_login").eq("id", user.id).maybeSingle());
  if (!perfil?.staff && !perfil?.portaria) throw new Erro(403, "sem_permissao");

  const [d] = ler(await db.from("documentos").select("*").eq("id", String(c.documento_id ?? "")).limit(1));
  if (!d || (d.dono !== user.id && !(perfil.staff && perfil.admin))) throw new Erro(404, "documento_nao_encontrado");
  const ator = user.email ?? perfil.github_login ?? user.id;
  const audit = async (evento: string, detalhe = {}) =>
    ler(await db.rpc("registrar_auditoria", { p_doc: d.id, p_ator: ator, p_evento: evento, p_detalhe: detalhe, p_ip: ipDe(req) }));
  const sigs = async () => ler(await db.from("signatarios").select("*").eq("documento_id", d.id).order("ordem"));

  switch (c.acao ?? "enviar") {
    case "enviar": {
      if (d.status !== "rascunho") throw new Erro(409, "status_invalido", "So rascunhos podem ser enviados.");
      const lista = await sigs();
      if (!lista.length) throw new Erro(422, "sem_signatarios", "Inclua ao menos um signatario.");
      for (const s of lista) {
        if (!EMAIL.test(s.email)) throw new Erro(422, "email_invalido", `E-mail invalido: ${s.nome}`);
        if (s.cpf && !cpfValido(s.cpf)) throw new Erro(422, "cpf_invalido", `CPF invalido: ${s.nome}`);
      }
      if (!String(d.arquivo_path).startsWith(`${d.dono}/`)) throw new Erro(422, "arquivo_invalido", "O arquivo deve estar na pasta do dono do documento.");
      if (prazoVencido(d.prazo)) throw new Erro(422, "prazo_vencido", "O prazo ja passou.");
      if (await sha256hex(await baixar(db, d.arquivo_path)) !== d.hash_sha256) throw new Erro(422, "hash_diferente", "O arquivo no armazenamento nao confere com o hash registrado.");
      const segredo = cfg("TOKEN_SECRET");
      cfg("SITE_URL");
      for (const s of lista) {
        const token_hash = await sha256hex(await tokenSignatario(segredo, s.id, d.id, s.email));
        ler(await db.from("signatarios").update({ token_hash, estado: "aguardando", convidado_em: null }).eq("id", s.id));
      }
      const up = ler(await db.from("documentos").update({ status: "pendente" }).eq("id", d.id).eq("status", "rascunho").select("id"));
      if (!up.length) throw new Erro(409, "status_invalido");
      const liberados = ler(await db.rpc("liberar_proximo", { p_doc: d.id })) as string[];
      await audit("enviado", { signatarios: lista.length, ordem: d.ordem });
      for (const s of lista.filter((x) => liberados.includes(x.id))) await enviarConvite(db, d, s);
      const links = [];
      for (const s of lista) {
        links.push({ signatario_id: s.id, nome: s.nome, email: s.email, link: linkSite(`assinar/${await tokenSignatario(segredo, s.id, d.id, s.email)}`) });
      }
      return { ok: true, links };
    }

    case "lembrar": {
      if (d.status !== "pendente") throw new Erro(409, "status_invalido");
      let n = 0;
      for (const s of (await sigs()).filter((x) => x.estado === "liberado")) {
        if (s.lembrete_em && Date.now() - new Date(s.lembrete_em).getTime() < 3600e3) continue; // 1 lembrete por hora
        await enviarConvite(db, d, s, true);
        ler(await db.from("signatarios").update({ lembrete_em: new Date().toISOString() }).eq("id", s.id));
        n++;
      }
      if (n) await audit("lembrete", { enviados: n });
      return { ok: true, enviados: n };
    }

    case "editar_signatario": { // corrige nome/e-mail/CPF de quem ainda nao assinou; se mudou o e-mail de quem ja foi convidado, reenvia o convite
      if (!["rascunho", "pendente"].includes(d.status)) throw new Erro(409, "status_invalido", "So documentos em rascunho ou pendentes podem ser editados.");
      const lista = await sigs();
      const s = lista.find((x: any) => x.id === String(c.signatario_id ?? ""));
      if (!s) throw new Erro(404, "signatario_nao_encontrado");
      if (["assinado", "recusado"].includes(s.estado)) throw new Erro(409, "signatario_final", "Quem ja assinou ou recusou nao pode ser alterado.");
      const nome = String(c.nome ?? s.nome).trim();
      const email = String(c.email ?? s.email).trim().toLowerCase();
      const cpf = c.cpf === undefined ? s.cpf : (String(c.cpf ?? "").replace(/\D/g, "") || null);
      if (!nome) throw new Erro(422, "nome_obrigatorio", "Informe o nome.");
      if (!EMAIL.test(email)) throw new Erro(422, "email_invalido", `E-mail invalido: ${nome}`);
      if (cpf && !cpfValido(cpf)) throw new Erro(422, "cpf_invalido", `CPF invalido: ${nome}`);
      if (lista.some((x: any) => x.id !== s.id && String(x.email).toLowerCase() === email)) throw new Erro(422, "email_repetido", "Ja ha outro signatario com este e-mail.");
      const mudouEmail = email !== String(s.email).toLowerCase();
      ler(await db.from("signatarios").update({ nome, email, cpf }).eq("id", s.id));
      await audit("signatario_editado", { signatario_id: s.id, nome, email_anterior: s.email, email_novo: email });
      // e-mail novo = link novo: o link que foi para o e-mail antigo deixa de valer, mesmo antes de o signatario ser liberado
      if (d.status === "pendente" && mudouEmail) ler(await db.from("signatarios").update({ token_hash: await sha256hex(await tokenSignatario(cfg("TOKEN_SECRET"), s.id, d.id, email)) }).eq("id", s.id));
      const reenviado = d.status === "pendente" && s.estado === "liberado" && mudouEmail;
      if (reenviado) await enviarConvite(db, d, { id: s.id, nome, email });
      return { ok: true, reenviado };
    }

    case "reenviar": { // reenvia o convite (nao o lembrete) a UM signatario que ja foi liberado; sem a trava de 1 h do lembrete, so 60 s contra clique duplo
      if (d.status !== "pendente") throw new Erro(409, "status_invalido");
      const s = (await sigs()).find((x: any) => x.id === String(c.signatario_id ?? ""));
      if (!s) throw new Erro(404, "signatario_nao_encontrado");
      if (s.estado !== "liberado") throw new Erro(409, "signatario_nao_liberado", "So quem esta liberado para assinar recebe o convite de novo.");
      if (s.lembrete_em && Date.now() - new Date(s.lembrete_em).getTime() < 60e3) throw new Erro(429, "aguarde", "Aguarde 1 minuto para reenviar de novo.");
      await enviarConvite(db, d, s);
      ler(await db.from("signatarios").update({ lembrete_em: new Date().toISOString() }).eq("id", s.id));
      await audit("convite_reenviado", { signatario_id: s.id, email: s.email });
      return { ok: true };
    }

    case "cancelar": {
      const motivo = String(c.motivo ?? "").trim();
      if (!motivo) throw new Erro(400, "motivo_obrigatorio", "Informe o motivo.");
      const up = ler(await db.from("documentos").update({ status: "cancelado" }).eq("id", d.id).in("status", ["rascunho", "pendente"]).select("id"));
      if (!up.length) throw new Erro(409, "status_invalido");
      await audit("cancelado", { motivo: motivo.slice(0, 1000) });
      return { ok: true };
    }

    case "refinalizar": { // concluido sem PDF final (falha na geracao): refaz
      if (d.pdf_final_path) throw new Erro(409, "ja_finalizado", "O PDF final ja existe.");
      return { ok: true, ...(await finalizarDocumento(db, d.id)) };
    }

    default:
      throw new Erro(400, "acao_invalida");
  }
});
