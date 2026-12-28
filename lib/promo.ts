import { round3 } from "./pricing";

export type Promo = {
  id: number;
  code: string;
  type: string;
  valeur: number;
  dateDebut: Date;
  dateFin: Date | null;
  utilisationMax: number | null;
  utilisations: number;
  actif: boolean;
};

/** Vérifie qu'un code promo peut réellement être utilisé à l'instant donné. */
export function verifierCodePromo(p: Promo | null | undefined, now: Date = new Date()): string | null {
  if (!p) return "Code promo introuvable.";
  if (!p.actif) return "Ce code promo n’est plus actif.";
  if (now.getTime() < new Date(p.dateDebut).getTime()) return "Ce code promo n’est pas encore valable.";
  if (p.dateFin && now.getTime() > new Date(p.dateFin).getTime()) return "Ce code promo a expiré.";
  if (p.utilisationMax !== null && p.utilisations >= p.utilisationMax) {
    return "Ce code promo a atteint sa limite d’utilisation.";
  }
  return null;
}

/** Calcule la remise en DT à partir du sous-total articles. */
export function calculerRemisePromo(p: Promo, sousTotal: number): number {
  if (sousTotal <= 0) return 0;
  const brute =
    p.type === "POURCENTAGE"
      ? round3((sousTotal * Math.min(100, Math.max(0, p.valeur))) / 100)
      : round3(Math.min(p.valeur, sousTotal));
  return round3(Math.max(0, Math.min(brute, sousTotal)));
}

export function libellePromo(p: Promo): string {
  return p.type === "POURCENTAGE" ? `-${p.valeur}%` : `-${p.valeur} DT`;
}
