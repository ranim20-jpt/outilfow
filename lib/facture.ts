import { TVA_TAUX } from "@/lib/constants";

/** Numéro de facture unique et lisible : FAC-2026-00042. */
export function numeroFacture(commandeId: number, date: Date): string {
  return `FAC-${date.getFullYear()}-${String(commandeId).padStart(5, "0")}`;
}

/**
 * Montant de TVA contenu dans un total TTC.
 * Les prix affichés étant déjà payables, la facture indique la TVA incluse.
 */
export function tvaIncluse(montantTTC: number): number {
  return Math.round((montantTTC - montantTTC / (1 + TVA_TAUX)) * 1000) / 1000;
}

export function montantHT(montantTTC: number): number {
  return Math.round((montantTTC / (1 + TVA_TAUX)) * 1000) / 1000;
}
