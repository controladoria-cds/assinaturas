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
  Y_ASSINATURA: 742, // topo dos carimbos do termo da portaria (pontos a partir do topo do A4)
  // Termo da portaria em uma página: logos, abertura, quadro da entrega, declarações e linhas de assinatura.
  async portaria(d, logos) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const limpa = (s) => String(s).replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/•/g, "-")
      .replace(/\s+/g, " ").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?").trim();
    const W = 595.28, H = 841.89, M = 56, BOX = 166, ROT = 104, PAD = 12;
    const PRETO = rgb(0.1, 0.1, 0.12), CINZA = rgb(0.4, 0.42, 0.46), LINHA = rgb(0.83, 0.84, 0.86), FUNDO = rgb(0.955, 0.957, 0.963), VERMELHO = rgb(0.89, 0.02, 0.075);
    // Tenta 10, 9 e 8 pt até tudo caber acima das assinaturas.
    for (const tam of [10, 9, 8]) {
      const doc = await PDFDocument.create();
      const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
      const pg = doc.addPage([W, H]), ent = tam * 1.45;
      const escrever = (t, x, y, font = f, size = tam, color = PRETO) => pg.drawText(t, { x, y, size, font, color });
      const traco = (x1, y1, x2, color = LINHA, thickness = 0.6) => pg.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y1 }, color, thickness });
      const quebra = (txt, max, font = f, size = tam) => {
        const out = [];
        let atual = "";
        for (let p of limpa(txt).split(" ")) {
          while (font.widthOfTextAtSize(p, size) > max) { // palavra maior que a linha
            let k = p.length; while (font.widthOfTextAtSize(p.slice(0, k), size) > max) k--;
            if (atual) { out.push(atual); atual = ""; }
            out.push(p.slice(0, k)); p = p.slice(k);
          }
          const t = atual ? `${atual} ${p}` : p;
          if (font.widthOfTextAtSize(t, size) > max && atual) { out.push(atual); atual = p; } else atual = t;
        }
        if (atual) out.push(atual);
        return out;
      };
      const seara = await doc.embedPng(logos.seara), ctrl = await doc.embedPng(logos.ctrl);
      pg.drawImage(seara, { x: M, y: H - 36 - 52, width: 52 * seara.width / seara.height, height: 52 });
      pg.drawImage(ctrl, { x: W - M - 64 * ctrl.width / ctrl.height, y: H - 30 - 64, width: 64 * ctrl.width / ctrl.height, height: 64 });
      traco(M, H - 104, W - M, VERMELHO, 1.5);
      let y = H - 134;
      for (const l of quebra(d.titulo, W - 2 * M, fb, 15)) { escrever(l, M, y, fb, 15); y -= 20; }
      escrever(`Emitido em ${d.emitido}`, M, y, f, 9, CINZA);
      y -= 30;
      for (const l of quebra(d.abertura, W - 2 * M)) { escrever(l, M, y); y -= ent; }
      y -= 8;
      for (const [rotulo, valor] of d.itens) {
        const linhas = quebra(valor, W - 2 * M - ROT - 2 * PAD);
        const alt = linhas.length * ent + 10;
        pg.drawRectangle({ x: M, y: y - alt, width: ROT, height: alt, color: FUNDO });
        traco(M, y, W - M);
        escrever(rotulo, M + PAD, y - 5 - tam, fb, tam, CINZA);
        linhas.forEach((l, i) => escrever(l, M + ROT + PAD, y - 5 - tam - i * ent));
        y -= alt;
      }
      traco(M, y, W - M);
      y -= 30;
      escrever("Declaro que:", M, y, fb);
      y -= ent + 4;
      for (const [i, texto] of d.declaracoes.entries()) {
        escrever(`${i + 1}.`, M, y);
        for (const l of quebra(texto, W - 2 * M - 16)) { escrever(l, M + 16, y); y -= ent; }
        y -= 4;
      }
      if (y < H - TT.pdf.Y_ASSINATURA + 12) continue;
      const base = H - TT.pdf.Y_ASSINATURA - 46; // logo abaixo dos carimbos
      for (const [x, papel, nome] of [[M, "Quem entregou", d.envia], [595 - M - BOX, "Quem recebeu", d.recebe]]) {
        traco(x, base, x + BOX, PRETO);
        escrever(papel, x, base - 12, fb, 8, CINZA);
        escrever(quebra(nome, BOX, f, 9)[0] || "", x, base - 24, f, 9);
      }
      doc.setTitle(limpa(d.titulo));
      return doc.save();
    }
    throw new Error("O texto não cabe em uma página. Reduza a descrição ou as ressalvas.");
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
