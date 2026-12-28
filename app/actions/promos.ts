"use server";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { chargerPanier } from "@/lib/panier";
import { verifierCodePromo } from "@/lib/promo";
import { back, fstr } from "@/lib/utils";

export async function appliquerCodePromo(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const code = fstr(fd, "code").toUpperCase();
  if (!code) back("/panier", "Saisissez un code promo.");

  const promo = await prisma.codePromo.findUnique({ where: { code } });
  const erreur = verifierCodePromo(promo);
  if (erreur) back("/panier", erreur);

  const panier = await prisma.panier.findUnique({ where: { userId: user.id } });
  if (!panier) back("/panier", "Votre panier est vide.");
  const { lignes } = await chargerPanier(user.id, user.role);
  if (lignes.length === 0) back("/panier", "Votre panier est vide.");

  await prisma.panier.update({ where: { id: panier.id }, data: { codePromoId: promo!.id } });
  back("/panier", `Code ${code} appliqué.`, "ok");
}

export async function retirerCodePromo() {
  const user = await requireUser(CLIENT_ROLES);
  await prisma.panier.updateMany({ where: { userId: user.id }, data: { codePromoId: null } });
  back("/panier", "Code promo retiré.", "ok");
}
