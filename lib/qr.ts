import QRCode from "qrcode";

/** Contenu encodé dans le QR code d'une ligne de commande (facture ou preuve de livraison). */
export function contenuQrLigne(params: {
  commandeId: number;
  ligneId: number;
  codeStq: string;
}) {
  return `OUTILFLOW|${params.commandeId}|${params.ligneId}|${params.codeStq}`;
}

/** Génère un QR code en SVG autonome (imprimable, sans dépendance côté client). */
export async function qrSvg(texte: string, width = 72): Promise<string> {
  return QRCode.toString(texte, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    width,
    color: { dark: "#0d2c3f", light: "#ffffff" },
  });
}

/** Génère un QR code PNG en data URI (compatible avec les e-mails). */
export async function qrDataUrl(texte: string, width = 72): Promise<string> {
  return QRCode.toDataURL(texte, {
    type: "image/png",
    errorCorrectionLevel: "M",
    margin: 1,
    width,
    color: { dark: "#0d2c3f", light: "#ffffff" },
  });
}
