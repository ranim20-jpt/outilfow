"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { numeroFacture } from "@/lib/facture";
import { enregistrerHistoriqueCommande } from "@/lib/historique";
import { envoyerEmailFacture } from "@/lib/email";
import { back, fstr } from "@/lib/utils";

const MOIS = /^(0[1-9]|1[0-2])\/(\d{2})$/;

/**
 * Paiement simulé par carte bancaire.
 * Aucune donnée de carte n'est transmise à un prestataire ni enregistrée :
 * seuls le statut du paiement, la date et le numéro de facture sont stockés.
 */
export async function payerCommande(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const commandeId = Number(fd.get("commandeId"));
  const page = `/commandes/${commandeId}/paiement`;

  const commande = await prisma.commande.findFirst({ where: { id: commandeId, userId: user.id } });
  if (!commande) back("/commandes", "Commande introuvable.");
  if (commande.paiementStatut === "PAYE") redirect(`/commandes/${commande.id}/facture`);
  if (commande.statut === "ANNULEE") back(`/commandes/${commande.id}`, "Cette commande est annulée.");
  if (commande.modePaiement !== "EN_LIGNE") {
    back(`/commandes/${commande.id}`, "Cette commande se règle à la livraison ou au retrait.");
  }

  const titulaire = fstr(fd, "titulaire");
  const numero = fstr(fd, "numero").replace(/\s+/g, "");
  const expiration = fstr(fd, "expiration");
  const cvv = fstr(fd, "cvv");

  if (titulaire.length < 2) back(page, "Indiquez le nom inscrit sur la carte.");
  if (!/^\d{13,19}$/.test(numero)) back(page, "Numéro de carte invalide (13 à 19 chiffres).");

  const m = expiration.match(MOIS);
  if (!m) back(page, "Date d’expiration invalide (format MM/AA).");
  const mois = Number(m[1]);
  const annee = 2000 + Number(m[2]);
  const maintenant = new Date();
  if (annee < maintenant.getFullYear() || (annee === maintenant.getFullYear() && mois < maintenant.getMonth() + 1)) {
    back(page, "La carte est expirée.");
  }
  if (!/^\d{3,4}$/.test(cvv)) back(page, "Code de sécurité invalide.");

  const datePaiement = new Date();
  await prisma.commande.update({
    where: { id: commande.id },
    data: {
      paiementStatut: "PAYE",
      datePaiement,
      numeroFacture: commande.numeroFacture ?? numeroFacture(commande.id, datePaiement),
    },
  });
  await enregistrerHistoriqueCommande(prisma, commande.id, "PAYE", datePaiement);
  await envoyerEmailFacture(commande.id).catch(() => null);

  redirect(
    `/commandes/${commande.id}/facture?ok=${encodeURIComponent("Paiement accepté. Votre facture est prête et a été envoyée par e-mail.")}`,
  );
}

/** L'administrateur confirme un paiement en espèces (livraison ou retrait). */
export async function marquerPaye(fd: FormData) {
  await requireUser(["ADMIN"]);
  const commandeId = Number(fd.get("commandeId"));
  const commande = await prisma.commande.findUnique({ where: { id: commandeId } });
  if (!commande) back("/admin/commandes", "Commande introuvable.");
  if (commande.paiementStatut === "PAYE") back("/admin/commandes", "Cette commande est déjà payée.");

  const datePaiement = new Date();
  const modePaiement =
    commande.modePaiement ??
    (commande.modeRecuperation === "LIVRAISON" ? "A_LIVRAISON" : "AU_RETRAIT");
  await prisma.commande.update({
    where: { id: commande.id },
    data: {
      paiementStatut: "PAYE",
      modePaiement,
      datePaiement,
      numeroFacture: commande.numeroFacture ?? numeroFacture(commande.id, datePaiement),
    },
  });
  await enregistrerHistoriqueCommande(prisma, commande.id, "PAYE", datePaiement);
  await envoyerEmailFacture(commande.id).catch(() => null);
  back("/admin/commandes", `Commande #${commande.id} marquée comme payée. Facture envoyée au client.`, "ok");
}
