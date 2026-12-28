import { prisma } from "./db";
import { calculerPrix, round3 } from "./pricing";
import { calculerRemisePromo, verifierCodePromo, libellePromo } from "./promo";

/** Charge le panier d'un client avec les prix recalculés selon son rôle, les ventes flash et le code promo. */
export async function chargerPanier(userId: number, role: string) {
  const panier = await prisma.panier.findUnique({
    where: { userId },
    include: {
      codePromo: true,
      lignes: {
        include: { produit: { include: { venteFlash: true } } },
        orderBy: { id: "asc" },
      },
    },
  });
  const lignes = (panier?.lignes ?? []).map((l) => ({
    ...l,
    ...calculerPrix(l.produit, l.quantite, role, l.produit.venteFlash),
  }));
  const sousTotal = round3(lignes.reduce((s, l) => s + (l.sousTotal ?? 0), 0));
  const promo = panier?.codePromo ?? null;
  const promoValide = !verifierCodePromo(promo) ? promo : null;
  const remisePromo = promoValide ? calculerRemisePromo(promoValide, sousTotal) : 0;
  return {
    lignes,
    sousTotal,
    promo: promoValide,
    libellePromo: promoValide ? libellePromo(promoValide) : null,
    remisePromo,
    totalArticles: round3(sousTotal - remisePromo),
  };
}
