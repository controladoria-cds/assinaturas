// Agente local (verify_jwt=false): autenticado pela chave do agente (hash em `agentes`). Ver supabase/API.md.
import { baixar, Erro, ler, servir } from "../_shared/util.ts";
import { sha256hex } from "../_shared/regras.ts";
import { encodeBase64 } from "jsr:@std/encoding@1.0.5/base64";

servir(async (_req, c, db) => {
  if (typeof c.chave !== "string" || !c.chave) throw new Erro(401, "chave_invalida");
  const ag = ler(await db.from("agentes").select("dono").eq("chave_hash", await sha256hex(c.chave)).maybeSingle());
  if (!ag) throw new Erro(401, "chave_invalida", "Chave do agente invalida: gere outra no painel.");

  switch (c.acao ?? "listar") {
    case "listar": {
      const itens = ler(await db.from("fila_email").select("id, para, assunto, corpo, anexo_path")
        .eq("dono", ag.dono).is("enviado_em", null).is("erro", null).order("criado_em").limit(3)); // lote pequeno: anexos vao em base64
      const saida = [];
      for (const { anexo_path, ...i } of itens) {
        try {
          saida.push({ ...i, anexo: anexo_path ? { nome: anexo_path.split("/").pop(), b64: encodeBase64(await baixar(db, anexo_path)) } : null });
        } catch (e) { // item quebrado nao trava a fila
          await db.from("fila_email").update({ erro: String((e as Error).message).slice(0, 250) }).eq("id", i.id);
        }
      }
      return { itens: saida };
    }
    case "ok":
    case "erro": {
      const marca = c.acao === "ok" ? { enviado_em: new Date().toISOString() } : { erro: String(c.erro ?? "erro").slice(0, 250) };
      const up = ler(await db.from("fila_email").update(marca).eq("id", String(c.id ?? "")).eq("dono", ag.dono).select("id"));
      if (!up.length) throw new Erro(404, "item_nao_encontrado");
      return { ok: true };
    }
    default:
      throw new Erro(400, "acao_invalida");
  }
});
