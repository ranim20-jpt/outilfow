"use server";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { envoyerEmailFacture } from "@/lib/email";
import { changerStatutLivraison } from "@/lib/livraison";
import { back, fstr } from "@/lib/utils";

const AUTORISES = ["EN_PREPARATION", "EN_COURS", "LIVREE", "ECHEC"];

/**
 * Permet à un livreur de prendre en charge une livraison encore non affectée.
 * L'écriture conditionnelle (`livreurId: null`) évite que deux livreurs
 * s'emparent de la même livraison en même temps.
 */
export async function prendreEnCharge(fd: FormData) {
  const livreur = await requireUser(["LIVREUR"]);
  const livraisonId = Number(fd.get("livraisonId"));

  const livraison = await prisma.livraison.findUnique({
    where: { id: livraisonId },
    include: { commande: true },
  });
  if (!livraison) back("/livreur", "Livraison introuvable.");
  if (livraison.livreurId !== null) back("/livreur", "Cette livraison a déjà été prise en charge.");
  if (livraison.commande.statut === "ANNULEE") back("/livreur", "Cette commande a été annulée.");
  if (livraison.statut === "LIVREE" || livraison.statut === "ECHEC") {
    back("/livreur", "Cette livraison est déjà terminée.");
  }

  const r = await prisma.livraison.updateMany({
    where: { id: livraisonId, livreurId: null },
    data: { livreurId: livreur.id, dateAffectation: new Date() },
  });
  if (r.count !== 1) back("/livreur", "Cette livraison vient d’être prise par un autre livreur.");

  back("/livreur", `Commande #${livraison.commandeId} prise en charge.`, "ok");
}

export async function majStatutLivraison(fd: FormData) {
  const livreur = await requireUser(["LIVREUR"]);
  const livraisonId = Number(fd.get("livraisonId"));
  const statut = fstr(fd, "statut");
  if (!AUTORISES.includes(statut)) back("/livreur", "Statut invalide.");

  const livraison = await prisma.livraison.findUnique({ where: { id: livraisonId } });
  if (!livraison) back("/livreur", "Livraison introuvable.");
  // Une livraison non affectée est automatiquement prise en charge par le livreur
  // qui la valide : pas besoin de cliquer d'abord sur « Prendre en charge ».
  if (livraison.livreurId !== null && livraison.livreurId !== livreur.id) {
    back("/livreur", "Cette livraison est affectée à un autre livreur.");
  }
  if (livraison.livreurId === null) {
    const r = await prisma.livraison.updateMany({
      where: { id: livraisonId, livreurId: null },
      data: { livreurId: livreur.id, dateAffectation: new Date() },
    });
    if (r.count !== 1) back("/livreur", "Cette livraison vient d’être prise par un autre livreur.");
  }
  if (livraison.statut === "LIVREE" || livraison.statut === "ECHEC") {
    back("/livreur", "Cette livraison est déjà terminée.");
  }

  let commandeId: number;
  try {
    commandeId = await prisma.$transaction((tx) => changerStatutLivraison(tx, livraison.id, statut));
  } catch (e) {
    back("/livreur", e instanceof Error ? e.message : "Impossible de mettre à jour la livraison.");
  }
  if (statut === "LIVREE") {
    const mail = await envoyerEmailFacture(commandeId).catch((e) => ({
      sent: false as const,
      reason: e instanceof Error ? e.message : "Erreur e-mail",
    }));
    if (mail.sent) {
      back("/livreur", `Livraison #${livraison.id} terminée. Facture envoyée par e-mail au client.`, "ok");
    }
    back(
      "/livreur",
      `Livraison #${livraison.id} terminée, mais la facture n’a pas été envoyée par e-mail : ${mail.reason ?? "raison inconnue"}.`,
      "ok",
    );
  }
  back("/livreur", `Livraison #${livraison.id} mise à jour.`, "ok");
}
