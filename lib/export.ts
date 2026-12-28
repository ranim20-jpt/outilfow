import PDFDocument from "pdfkit";

export type Colonne = { titre: string; cle?: string; poids?: number };

function celluleTexte(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toLocaleString("fr-FR");
  return String(v);
}

/** CSV compatible Excel français (séparateur `;`, BOM UTF-8). */
export function construireCsv(colonnes: Colonne[], lignes: Record<string, unknown>[]): string {
  const echapper = (v: unknown) => {
    const s = celluleTexte(v).replace(/"/g, '""');
    return `"${s}"`;
  };
  const entete = colonnes.map((c) => echapper(c.titre)).join(";");
  const corps = lignes.map((l) => colonnes.map((c) => echapper(l[c.cle ?? ""])).join(";"));
  return "\uFEFF" + [entete, ...corps].join("\r\n") + "\r\n";
}

/** Remplace les caractères non pris en charge par Helvetica (WinAnsi). */
function pourPdf(s: string): string {
  return celluleTexte(s)
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/æ/g, "ae")
    .replace(/Æ/g, "AE")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function tronquer(doc: PDFKit.PDFDocument, texte: string, largeur: number): string {
  if (doc.widthOfString(texte) <= largeur) return texte;
  let t = texte;
  while (t.length > 1 && doc.widthOfString(t + "...") > largeur) t = t.slice(0, -1);
  return t + "...";
}

/** Génère un rapport PDF paysage avec en-tête, tableau et numéros de page. */
export function construirePdf(params: {
  titre: string;
  sousTitre: string;
  colonnes: Colonne[];
  lignes: Record<string, unknown>[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 32, info: { Title: params.titre } });
    const morceaux: Buffer[] = [];
    doc.on("data", (c: Buffer) => morceaux.push(c));
    doc.on("end", () => resolve(Buffer.concat(morceaux)));
    doc.on("error", reject);

    const largeurUtile = doc.page.width - 64;
    const poidsTotal = params.colonnes.reduce((s, c) => s + (c.poids ?? 1), 0) || 1;
    const largeurs = params.colonnes.map((c) => (largeurUtile * (c.poids ?? 1)) / poidsTotal);
    const hauteurLigne = 18;
    let y = 0;

    const entete = () => {
      doc.rect(0, 0, doc.page.width, 74).fill("#0e2a3a");
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(16).text(pourPdf(params.titre), 32, 18);
      doc
        .fillColor("#b9d6e5")
        .font("Helvetica")
        .fontSize(9)
        .text(pourPdf(params.sousTitre), 32, 42);
      y = 90;

      doc.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff");
      let x = 32;
      params.colonnes.forEach((c, i) => {
        doc.rect(x, y, largeurs[i], 20).fill("#1d4d69");
        doc.fillColor("#ffffff").text(pourPdf(c.titre).toUpperCase(), x + 5, y + 6, {
          width: largeurs[i] - 10,
          height: 10,
          lineBreak: false,
        });
        x += largeurs[i];
      });
      y += 20;
      doc.fillColor("#1f2937");
    };

    const nouvellePage = () => {
      doc.addPage({ size: "A4", layout: "landscape", margin: 32 });
      entete();
    };

    entete();
    doc.font("Helvetica").fontSize(8.5);

    params.lignes.forEach((ligne, index) => {
      if (y + hauteurLigne > doc.page.height - 44) nouvellePage();
      if (index % 2 === 1) doc.rect(32, y, largeurUtile, hauteurLigne).fill("#f2f7fa");
      let x = 32;
      doc.fillColor("#1f2937").font("Helvetica");
      params.colonnes.forEach((c, i) => {
        const texte = tronquer(doc, pourPdf(celluleTexte(ligne[c.cle ?? ""])), largeurs[i] - 10);
        doc.text(texte, x + 5, y + 5, { width: largeurs[i] - 10, height: 10, lineBreak: false });
        x += largeurs[i];
      });
      y += hauteurLigne;
    });

    if (params.lignes.length === 0) {
      doc.fillColor("#6b7280").font("Helvetica").fontSize(10).text("Aucune donnée.", 32, y + 12);
    }

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#6b7280")
        .text(`OutilFlow · Quincaillerie Bochtiba · Page ${i + 1} / ${pages.count}`, 32, doc.page.height - 30, {
          align: "right",
          width: largeurUtile,
        });
    }
    doc.end();
  });
}
