"use server";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { back } from "@/lib/utils";

export async function basculerFavori(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const produitId = Number(fd.get("produitId"));
  const retourRaw = String(fd.get("retour") ?? "/favoris");
  const retour = retourRaw.startsWith("/") && !retourRaw.startsWith("//") ? retourRaw : "/favoris";
  const produit = await prisma.produit.findFirst({ where: { id: produitId, actif: true } });
  if (!produit) back(retour, "Produit introuvable.");

  const existant = await prisma.favori.findUnique({
    where: { userId_produitId: { userId: user.id, produitId } },
  });
  if (existant) {
    await prisma.favori.delete({ where: { id: existant.id } });
    back(retour, "Retiré des favoris.", "ok");
  }
  await prisma.favori.create({ data: { userId: user.id, produitId } });
  back(retour, "Ajouté aux favoris.", "ok");
}
