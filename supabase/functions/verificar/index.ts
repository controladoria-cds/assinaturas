// Publica (verify_jwt=false). Devolve so o minimo: sem e-mail, CPF, IP ou token.
import { Erro, ler, servir } from "../_shared/util.ts";

servir(async (_req, c, db) => {
  if (c.acao === "validar_hash") {
    const h = String(c.sha256 ?? "").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h)) throw new Erro(400, "hash_invalido", "SHA-256 deve ter 64 caracteres hexadecimais.");
    const campos = "titulo, status, codigo_verificacao";
    let [doc] = ler(await db.from("documentos").select(campos).eq("hash_sha256", h).neq("status", "rascunho").limit(1));
    let tipo = "original";
    if (!doc) { // PDF final carimbado: hash gravado na auditoria
      const [a] = ler(await db.from("auditoria").select("documento_id").eq("evento", "concluido").eq("detalhe->>hash_final", h).limit(1));
      if (a) { [doc] = ler(await db.from("documentos").select(campos).eq("id", a.documento_id).limit(1)); tipo = "final"; }
    }
    return doc ? { encontrado: true, tipo, documento: doc } : { encontrado: false };
  }

  const codigo = String(c.codigo ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6,20}$/.test(codigo)) throw new Erro(400, "codigo_invalido", "Codigo invalido.");
  const [d] = ler(await db.from("documentos").select("id, titulo, status, hash_sha256, criado_em").eq("codigo_verificacao", codigo).neq("status", "rascunho").limit(1));
  if (!d) throw new Erro(404, "nao_encontrado", "Codigo nao encontrado.");
  const sigs = ler(await db.from("signatarios").select("nome, ordem, estado, assinatura:assinaturas(assinado_em)").eq("documento_id", d.id).order("ordem"));
  return {
    ok: true,
    documento: { titulo: d.titulo, status: d.status, hash_sha256: d.hash_sha256, criado_em: d.criado_em },
    signatarios: sigs.map((s: any) => ({ nome: s.nome, estado: s.estado, assinado_em: s.assinatura?.assinado_em ?? null })),
  };
});
