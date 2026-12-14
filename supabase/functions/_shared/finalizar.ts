// Documento concluido: gera PDF carimbado + certificado, guarda no bucket e envia ao remetente (dono) e a `enviar_para`.
import { baixar, type Db, enviarEmail, Erro, ler, linkSite } from "./util.ts";
import { gerarFinal, type Marca } from "./pdf.ts";
import { iguais, sha256hex } from "./regras.ts";

export async function finalizarDocumento(db: Db, documentoId: string): Promise<{ pdf_final_path: string; hash_final: string }> {
  const d = ler(await db.from("documentos").select("*").eq("id", documentoId).single());
  if (d.status !== "concluido") throw new Erro(409, "nao_concluido");
  const sigs = ler(await db.from("signatarios").select("*, assinatura:assinaturas(ip, assinado_em, hash_documento)").eq("documento_id", d.id));
  const marcas: Marca[] = sigs.map((s: any) => ({
    ordem: s.ordem, nome: s.nome, email: s.email, cpf: s.cpf, pagina: s.pagina, x: s.x, y: s.y, w: s.w, h: s.h,
    ip: s.assinatura?.ip ?? null, assinado_em: s.assinatura?.assinado_em, hash_documento: s.assinatura?.hash_documento,
  }));
  const original = await baixar(db, d.arquivo_path);
  if (!iguais(await sha256hex(original), d.hash_sha256)) throw new Erro(409, "documento_alterado", "O arquivo original nao confere com o hash registrado. Finalizacao bloqueada.");
  // Termo da portaria sai sem a pagina de certificado (titulo e tag postos por js/views-portaria.js).
  const portaria = d.titulo.startsWith("Entrega de documentos e encomendas - Portaria") && (d.tags ?? []).includes("Portaria");
  const pdf = await gerarFinal(original, {
    sem_certificado: portaria,
    titulo: d.titulo, codigo_verificacao: d.codigo_verificacao, hash_sha256: d.hash_sha256,
    url_verificar: linkSite(`verificar/${d.codigo_verificacao}`),
  }, marcas);
  const path = `${d.dono}/${d.id}/final.pdf`;
  const up = await db.storage.from("termos").upload(path, pdf, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Erro(500, "storage", up.error.message);
  const hash_final = await sha256hex(pdf);
  ler(await db.from("documentos").update({ pdf_final_path: path }).eq("id", d.id));
  ler(await db.rpc("registrar_auditoria", { p_doc: d.id, p_ator: "sistema", p_evento: "concluido", p_detalhe: { hash_final, pdf_final_path: path } }));
  const destinos = new Map<string, string>(); // minusculo -> endereco, sem repetir
  try {
    const dono = await db.auth.admin.getUserById(d.dono);
    if (dono.data?.user?.email) destinos.set(dono.data.user.email.toLowerCase(), dono.data.user.email);
  } catch (e) { console.error("e-mail do remetente indisponivel", e); } // nao derruba a finalizacao
  for (const e of d.enviar_para ?? []) destinos.set(String(e).toLowerCase(), e);
  for (const para of destinos.values()) {
    await enviarEmail(db, {
      dono: d.dono, para, anexo_path: path,
      assunto: `Documento assinado: ${d.titulo}`,
      corpo: `Todas as assinaturas de "${d.titulo}" foram concluidas.\n\nO PDF final${portaria ? "" : ", com certificado,"} segue em anexo.\nCodigo de verificacao: ${d.codigo_verificacao}\nVerificar: ${linkSite(`verificar/${d.codigo_verificacao}`)}`,
    });
  }
  return { pdf_final_path: path, hash_final };
}
