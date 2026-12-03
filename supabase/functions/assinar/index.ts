// Publica (verify_jwt=false): autenticada pelo token do link. Ver supabase/API.md.
import { baixar, type Db, enviarConvite, Erro, ipDe, ler, servir } from "../_shared/util.ts";
import { finalizarDocumento } from "../_shared/finalizar.ts";
import { iguais, mascararCpf, mascararEmail, prazoVencido, proximoLiberado, sha256hex } from "../_shared/regras.ts";
async function carregar(db: Db, token: unknown) {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) throw new Erro(404, "link_invalido", "Link invalido.");
  const s = ler(await db.from("signatarios").select("*, documento:documentos(*)").eq("token_hash", await sha256hex(token)).maybeSingle());
  if (!s) throw new Erro(404, "link_invalido", "Link invalido.");
  const { documento: d, ...sig } = s;
  if (d.status === "pendente" && prazoVencido(d.prazo)) {
    ler(await db.rpc("expirar_documentos"));
    d.status = "expirado";
  }
  const todos = ler(await db.from("signatarios").select("id, ordem, estado").eq("documento_id", d.id));
  let motivo: string | null = null;
  if (d.status !== "pendente") motivo = `documento_${d.status}`;
  else if (sig.estado === "assinado") motivo = "ja_assinou";
  else if (sig.estado === "recusado") motivo = "ja_recusou";
  else if (sig.estado !== "liberado" || !proximoLiberado(d.ordem, todos).includes(sig.id)) motivo = "aguardando_vez";
  return { d, sig, motivo };
}

const exigir = (motivo: string | null) => {
  if (motivo) throw new Erro(409, motivo, "Este documento nao pode ser assinado agora.");
};

const url = async (db: Db, path: string) => ler(await db.storage.from("termos").createSignedUrl(path, 300))!.signedUrl;

servir(async (req, c, db) => {
  const ip = ipDe(req), ua = req.headers.get("user-agent");
  const { d, sig, motivo } = await carregar(db, c.token);
  const audit = async (evento: string, detalhe = {}) =>
    ler(await db.rpc("registrar_auditoria", { p_doc: d.id, p_ator: sig.nome, p_evento: evento, p_detalhe: detalhe, p_ip: ip }));

  // Sem codigo por e-mail: quem tem o link (token unico, enviado ao e-mail do signatario) confirma digitando o proprio e-mail.
  // Limite: 5 erros por link por hora (vale tambem para o e-mail certo enquanto bloqueado); cada erro fica na auditoria com o signatario.
  const LIMITE_ERROS = 5;
  const checarEmail = async (email: unknown) => {
    // janela de 1 h, zerada quando o operador reenvia o convite ou corrige o e-mail deste signatario
    let desde = new Date(Date.now() - 3600e3).toISOString();
    const reset = ler(await db.from("auditoria").select("criado_em").eq("documento_id", d.id).in("evento", ["convite_reenviado", "signatario_editado"])
      .eq("detalhe->>signatario_id", sig.id).order("criado_em", { ascending: false }).limit(1));
    if (reset[0] && reset[0].criado_em > desde) desde = reset[0].criado_em;
    const r = await db.from("auditoria").select("id", { head: true, count: "exact" })
      .eq("documento_id", d.id).eq("evento", "email_errado").eq("detalhe->>signatario_id", sig.id).gte("criado_em", desde);
    if (r.error) throw new Erro(500, "db", r.error.message);
    if ((r.count ?? 0) >= LIMITE_ERROS) throw new Erro(429, "muitas_tentativas", "Muitas tentativas com e-mail errado. Aguarde 1 hora ou peca um novo link a quem enviou o documento.");
    if (String(email ?? "").trim().toLowerCase() !== String(sig.email).trim().toLowerCase()) {
      await audit("email_errado", { signatario_id: sig.id });
      throw new Erro(422, "email_errado", "O e-mail digitado nao confere com o do convite.");
    }
  };

  switch (c.acao) {
    case "abrir": {
      const ver = !motivo || sig.estado === "assinado"; // quem ainda nao e a vez nao ve o PDF
      if (!motivo) await audit("aberto");
      return {
        ok: true,
        pode_assinar: !motivo,
        motivo,
        documento: { id: d.id, titulo: d.titulo, status: d.status, prazo: d.prazo, codigo_verificacao: d.codigo_verificacao, hash_sha256: d.hash_sha256 },
        signatario: { nome: sig.nome, email_mascarado: mascararEmail(sig.email), cpf_mascarado: mascararCpf(sig.cpf), estado: sig.estado },
        caixa: { pagina: sig.pagina, x: sig.x, y: sig.y, w: sig.w, h: sig.h },
        pdf_url: ver && d.status !== "cancelado" ? await url(db, d.arquivo_path) : null,
        pdf_final_url: d.status === "concluido" && d.pdf_final_path ? await url(db, d.pdf_final_path) : null,
      };
    }

    case "confirmar_assinatura": {
      exigir(motivo);
      await checarEmail(c.email);
      const hash = await sha256hex(await baixar(db, d.arquivo_path));
      if (!iguais(hash, d.hash_sha256)) {
        await audit("hash_divergente", { esperado: d.hash_sha256, calculado: hash });
        throw new Erro(409, "documento_alterado", "O arquivo nao confere com o registrado. Assinatura bloqueada.");
      }
      const { data, error } = await db.rpc("registrar_assinatura", {
        p_signatario: sig.id, p_otp: null, p_hash: hash, p_ip: ip, p_ua: ua,
        p_dados: { nome: sig.nome, email: sig.email, cpf: sig.cpf },
      });
      if (error) throw new Erro(409, /estado_invalido|duplicate/.test(error.message) ? "estado_invalido" : "db", error.message);
      let final = false;
      for (const id of data.liberados as string[]) {
        const prox = ler(await db.from("signatarios").select("id, nome, email").eq("id", id).single());
        await enviarConvite(db, d, prox);
      }
      if (data.concluido) {
        try { await finalizarDocumento(db, d.id); final = true; }
        catch (e) { // assinatura ja esta gravada; staff regera com enviar{acao:'refinalizar'}
          console.error(e);
          await audit("falha_finalizar", { erro: String((e as Error).message).slice(0, 200) });
        }
      }
      return { ok: true, concluido: !!data.concluido, pdf_final_gerado: final, codigo_verificacao: d.codigo_verificacao };
    }

    case "recusar": {
      exigir(motivo);
      const m = String(c.motivo ?? "").trim();
      if (!m) throw new Erro(400, "motivo_obrigatorio", "Informe o motivo da recusa.");
      await checarEmail(c.email);
      const { error } = await db.rpc("registrar_recusa", { p_signatario: sig.id, p_motivo: m.slice(0, 1000), p_ip: ip, p_otp: null });
      if (error) throw new Erro(409, "estado_invalido", error.message);
      return { ok: true };
    }

    default:
      throw new Erro(400, "acao_invalida");
  }
});
