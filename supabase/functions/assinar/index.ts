// Publica (verify_jwt=false): autenticada pelo token do link. Ver supabase/API.md.
import { baixar, type Db, enviarConvite, enviarEmail, Erro, ipDe, ler, servir } from "../_shared/util.ts";
import { finalizarDocumento } from "../_shared/finalizar.ts";
import {
  hashOtp, iguais, mascararCpf, mascararEmail, OTP_MAX_TENTATIVAS, OTP_VALIDADE_MIN, podeEmitirOtp,
  prazoVencido, proximoLiberado, sha256hex, validarOtp,
} from "../_shared/regras.ts";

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

  // Valida o codigo (assinar e recusar): 5 tentativas atomicas, 10 min, uso unico. Devolve o id do OTP.
  const checarOtp = async (otp: unknown): Promise<string> => {
    if (!/^\d{6}$/.test(String(otp ?? ""))) throw new Erro(400, "otp_formato", "O codigo tem 6 digitos.");
    const [pre] = ler(await db.from("otps").select("*").eq("signatario_id", sig.id).eq("usado", false).order("criado_em", { ascending: false }).limit(1));
    const r = validarOtp(pre ?? null, await hashOtp(String(otp), sig.id));
    const msg: Record<string, string> = { inexistente: "Peca um codigo primeiro.", usado: "Codigo ja usado.", expirado: "Codigo expirado. Peca outro.", bloqueado: "Tentativas esgotadas. Peca outro codigo." };
    if (r in msg) throw new Erro(422, `otp_${r}`, msg[r]);
    const tent = ler(await db.rpc("otp_tentar", { p_otp: pre.id })) as number | null;
    if (tent === null) throw new Erro(422, "otp_bloqueado", msg.bloqueado);
    if (r === "errado") {
      await audit("otp_errado", { tentativas: tent });
      throw new Erro(422, "otp_errado", "Codigo incorreto.", { restantes: OTP_MAX_TENTATIVAS - tent });
    }
    return pre.id;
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

    case "pedir_otp": {
      exigir(motivo);
      const dados = ler(await db.from("otps").select("criado_em").eq("signatario_id", sig.id).gte("criado_em", new Date(Date.now() - 24 * 3600e3).toISOString()));
      const chk = podeEmitirOtp(dados);
      if (!chk.ok) throw new Erro(429, chk.motivo, chk.motivo === "intervalo" ? `Aguarde ${chk.espera_s}s para pedir outro codigo.` : "Limite de codigos em 24h atingido.", { espera_s: chk.espera_s });
      // shortcut: janela de corrida entre dois pedidos simultaneos (so geraria um codigo a mais); trava no banco se virar problema.
      const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
      const exp = new Date(Date.now() + OTP_VALIDADE_MIN * 60e3).toISOString();
      ler(await db.from("otps").insert({ signatario_id: sig.id, codigo_hash: await hashOtp(codigo, sig.id), expira_em: exp, ip, user_agent: ua }));
      await enviarEmail(db, {
        dono: d.dono, para: sig.email, assunto: `Codigo de assinatura: ${codigo}`,
        corpo: `Seu codigo para assinar "${d.titulo}" e ${codigo}.\nValido por ${OTP_VALIDADE_MIN} minutos. Nao compartilhe.`,
      });
      await audit("otp_emitido");
      return { ok: true, expira_em: exp, email_mascarado: mascararEmail(sig.email) };
    }

    case "confirmar_assinatura": {
      exigir(motivo);
      const otpId = await checarOtp(c.otp);
      const hash = await sha256hex(await baixar(db, d.arquivo_path));
      if (!iguais(hash, d.hash_sha256)) {
        await audit("hash_divergente", { esperado: d.hash_sha256, calculado: hash });
        throw new Erro(409, "documento_alterado", "O arquivo nao confere com o registrado. Assinatura bloqueada.");
      }
      const { data, error } = await db.rpc("registrar_assinatura", {
        p_signatario: sig.id, p_otp: otpId, p_hash: hash, p_ip: ip, p_ua: ua,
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
      const otpId = await checarOtp(c.otp);
      const { error } = await db.rpc("registrar_recusa", { p_signatario: sig.id, p_motivo: m.slice(0, 1000), p_ip: ip, p_otp: otpId });
      if (error) throw new Erro(409, "estado_invalido", error.message);
      return { ok: true };
    }

    default:
      throw new Erro(400, "acao_invalida");
  }
});
