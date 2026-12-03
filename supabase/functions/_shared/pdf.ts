// Carimbo visivel + certificado em PDF (pdf-lib). Texto em WinAnsi (Helvetica): acentos pt-BR ok, resto vira '?'.
import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from "npm:pdf-lib@1.17.1";
import { fmtBRT, mascararCpf } from "./regras.ts";

export type Marca = {
  ordem: number; nome: string; email: string; cpf: string | null; ip: string | null;
  pagina: number | null; x: number | null; y: number | null; w: number; h: number;
  assinado_em: string; hash_documento: string;
};
export type DocInfo = { titulo: string; codigo_verificacao: string; hash_sha256: string; url_verificar: string };

const MARGEM = 20;
const t = (s: string, n = 200) => (s ?? "").normalize("NFC").slice(0, n).replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
const VERDE = rgb(0.043, 0.42, 0.247), TINTA = rgb(0.078, 0.137, 0.18), CINZA = rgb(0.29, 0.357, 0.408);

function carimbo(page: PDFPage, m: Marca, i: number, codigo: string, f: PDFFont, fb: PDFFont) {
  const { width: W, height: H } = page.getSize(); // shortcut: ignora /Rotate da pagina
  // x,y vem do canto superior esquerdo; sem posicao: canto inferior direito, empilhado pela ordem.
  const left = m.pagina && m.x != null ? m.x : W - m.w - MARGEM;
  const top = m.pagina && m.y != null ? m.y : Math.max(H - m.h - MARGEM - i * (m.h + 6), MARGEM);
  const x = Math.min(Math.max(left, 0), Math.max(W - m.w, 0));
  const y = Math.min(Math.max(H - top - m.h, 0), Math.max(H - m.h, 0));
  // Estilo B4: texto preto sem caixa, 4 linhas e um traco embaixo. shortcut: fuso fixo -03:00 (Brasilia sem horario de verao); `codigo` fica so no certificado.
  const PRETO = rgb(0, 0, 0), e = m.w / 166, S = 7 * e, L = 8.5 * e; // texto escala com a largura da caixa (base 166 pt)
  const cpf = mascararCpf(m.cpf);
  const linhas = ["Assinado eletronicamente por:", t(m.nome, 60), ...(cpf ? [`CPF: ${cpf}`] : []), `Data: ${fmtBRT(m.assinado_em)} -03:00`];
  linhas.forEach((s, k) => {
    let txt = s; while (txt.length > 3 && f.widthOfTextAtSize(txt, S) > m.w - 4 * e) txt = txt.slice(0, -1);
    page.drawText(txt, { x: x + 2 * e, y: y + m.h - 8 * e - k * L, size: S, font: f, color: PRETO });
  });
  page.drawLine({ start: { x, y: y + 2 * e }, end: { x: x + m.w, y: y + 2 * e }, thickness: 0.5, color: PRETO });
}

/** Original + carimbos + paginas de certificado. Lanca se o PDF for protegido/ilegivel. */
export async function gerarFinal(original: Uint8Array, doc: DocInfo, marcas: Marca[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(original);
  const f = await pdf.embedFont(StandardFonts.Helvetica), fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const paginas = pdf.getPages();
  marcas.forEach((m, i) => {
    const p = paginas[Math.min(Math.max(m.pagina ?? paginas.length, 1), paginas.length) - 1];
    carimbo(p, m, i, doc.codigo_verificacao, f, fb);
  });
  certificado(pdf, doc, marcas, f, fb);
  return await pdf.save();
}

function certificado(pdf: PDFDocument, doc: DocInfo, marcas: Marca[], f: PDFFont, fb: PDFFont) {
  const W = 595, H = 842, E = 50;
  let p = pdf.addPage([W, H]), y = H - E;
  const linha = (txt: string, o: { size?: number; bold?: boolean; cor?: ReturnType<typeof rgb> } = {}) => {
    const size = o.size ?? 9, font = o.bold ? fb : f, max = W - 2 * E;
    // quebra por largura; palavra maior que a linha (hash) e cortada em pedacos
    let atual = "";
    const emitir = (s: string) => {
      if (y < E + 20) { p = pdf.addPage([W, H]); y = H - E; }
      p.drawText(s, { x: E, y, size, font, color: o.cor ?? TINTA });
      y -= size + 4;
    };
    for (let w of t(txt, 600).split(" ")) {
      while (font.widthOfTextAtSize(w, size) > max) {
        let k = w.length; while (font.widthOfTextAtSize(w.slice(0, k), size) > max) k--;
        if (atual) { emitir(atual); atual = ""; }
        emitir(w.slice(0, k)); w = w.slice(k);
      }
      const cand = atual ? `${atual} ${w}` : w;
      if (font.widthOfTextAtSize(cand, size) > max) { emitir(atual); atual = w; } else atual = cand;
    }
    if (atual) emitir(atual);
  };
  linha("Certificado de assinaturas eletronicas", { size: 16, bold: true }); y -= 6;
  linha(`Documento: ${doc.titulo}`, { bold: true });
  linha(`Codigo de verificacao: ${doc.codigo_verificacao}`);
  linha(`Verifique em: ${doc.url_verificar}`);
  linha("Hash SHA-256 do documento original:");
  linha(doc.hash_sha256, { size: 8, cor: CINZA }); y -= 8;
  for (const m of [...marcas].sort((a, b) => a.ordem - b.ordem)) {
    linha(m.nome, { bold: true, size: 10 });
    if (mascararCpf(m.cpf)) linha(`CPF: ${mascararCpf(m.cpf)}`);
    linha(`E-mail: ${m.email}`);
    linha(`Assinado em: ${fmtBRT(m.assinado_em)} (horario de Brasilia)`);
    linha("Autenticacao: link pessoal enviado ao e-mail do signatario e confirmacao do e-mail digitado por ele.");
    linha(`Hash do documento no ato: ${m.hash_documento}`, { size: 7.5, cor: CINZA });
    y -= 8;
  }
}
