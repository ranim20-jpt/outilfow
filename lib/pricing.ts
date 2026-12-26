export type Tarif = "DETAIL" | "GROS" | "PROMO";

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

type ProduitPrix = {
  prixDetail: number | null;
  prixGros: number | null;
  quantiteMinGros: number;
};

/** Données minimales d'une vente flash (compatibles avec le modèle Prisma). */
export type PromoPrix = {
  prixPromo: number;
  dateDebut: Date | string;
  dateFin: Date | string;
  active: boolean;
};

/** Indique si une vente flash est active à l'instant donné. */
export function promoEnCours(promo: PromoPrix | null | undefined, now: Date = new Date()): boolean {
  if (!promo || !promo.active) return false;
  const debut = new Date(promo.dateDebut).getTime();
  const fin = new Date(promo.dateFin).getTime();
  const t = now.getTime();
  return Number.isFinite(debut) && Number.isFinite(fin) && t >= debut && t <= fin;
}

/**
 * Prix promotionnel à afficher : uniquement si la vente flash est active et
 * strictement moins chère que le prix de détail habituel.
 */
export function promoAffichee(
  promo: PromoPrix | null | undefined,
  prixDetail: number | null,
  now: Date = new Date(),
) {
  if (prixDetail === null || !promoEnCours(promo, now)) return null;
  if (!(promo!.prixPromo < prixDetail)) return null;
  const remise = Math.round((1 - promo!.prixPromo / prixDetail) * 100);
  return { prixPromo: promo!.prixPromo, remise: Math.max(0, remise), dateFin: new Date(promo!.dateFin) };
}

/**
 * Règle de tarification : le prix de gros s'applique uniquement aux clients
 * professionnels, dès que la quantité atteint la quantité minimale du produit.
 * Une vente flash active remplace le prix normal si elle est plus avantageuse.
 */
export function calculerPrix(
  p: ProduitPrix,
  quantite: number,
  role?: string | null,
  promo?: PromoPrix | null,
  now: Date = new Date(),
) {
  const gros =
    role === "PROFESSIONNEL" &&
    p.prixDetail !== null &&
    p.prixGros !== null &&
    quantite >= p.quantiteMinGros;
  const prixNormal = gros ? p.prixGros : p.prixDetail;

  if (promoEnCours(promo, now) && prixNormal !== null && promo!.prixPromo < prixNormal) {
    return {
      tarif: "PROMO" as Tarif,
      prixUnitaire: promo!.prixPromo,
      sousTotal: round3(promo!.prixPromo * quantite),
    };
  }

  return {
    tarif: (gros ? "GROS" : "DETAIL") as Tarif,
    prixUnitaire: prixNormal,
    sousTotal: prixNormal === null ? null : round3(prixNormal * quantite),
  };
}
