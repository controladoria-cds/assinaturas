// Gera PDF A4 de texto no navegador (modelo + dados da planilha) com pdf-lib.
window.TT = window.TT || {};
TT.pdf = {
  async texto(titulo, corpo) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    // Helvetica (WinAnsi): troca aspas/travessões e o que não cabe por "?"; mantém quebra de linha.
    const limpa = (s) => String(s)
      .replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/•/g, "-")
      .replace(/\r/g, "").replace(/\t/g, "  ")
      .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, "?");
    const doc = await PDFDocument.create();
    const fonte = await doc.embedFont(StandardFonts.Helvetica);
    const neg = await doc.embedFont(StandardFonts.HelveticaBold);
    const M = 56, W = 595.28, H = 841.89, tam = 11, ent = 16;
    let pg = doc.addPage([W, H]);
    let y = H - M;
    const nova = () => { pg = doc.addPage([W, H]); y = H - M; };
    const linha = (t, f, s) => {
      if (y < M + s) nova();
      pg.drawText(t, { x: M, y: y - s, size: s, font: f, color: rgb(0.1, 0.1, 0.1) });
      y -= s === tam ? ent : s + 8;
    };
    const quebra = (txt, f, s) => {
      const out = [];
      for (const par of limpa(txt).split("\n")) {
        let atual = "";
        for (const pal of par.split(/ +/)) {
          const t = atual ? atual + " " + pal : pal;
          if (f.widthOfTextAtSize(t, s) > W - 2 * M && atual) { out.push(atual); atual = pal; } else atual = t;
        }
        out.push(atual);
      }
      return out;
    };
    for (const l of quebra(titulo, neg, 15)) linha(l, neg, 15);
    y -= 8;
    for (const l of quebra(corpo, fonte, tam)) linha(l, fonte, tam);
    doc.setTitle(limpa(titulo));
    return doc.save();
  },
  // Substitui {{variavel}} pelos dados da linha; devolve {texto, faltando[]}
  preencher(corpo, dados) {
    const falta = new Set();
    const texto = corpo.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => {
      k = k.toLowerCase();
      if (dados[k] == null || dados[k] === "") { falta.add(k); return m; }
      return dados[k];
    });
    return { texto, faltando: [...falta] };
  },
};
