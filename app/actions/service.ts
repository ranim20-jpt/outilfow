"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { back, fstr } from "@/lib/utils";

const noteValide = (n: number) => Number.isInteger(n) && n >= 1 && n <= 5;

/** Avis sur la commande, le livreur et le service, possible uniquement après réception. */
export async function enregistrerAvis(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const commandeId = Number(fd.get("commandeId"));
  const commande = await prisma.commande.findFirst({
    where: { id: commandeId, userId: user.id },
    include: { livraison: true },
  });
  if (!commande) back("/avis", "Commande introuvable.");
  const recue = commande.statut === "TERMINEE" || commande.livraison?.statut === "LIVREE";
  if (!recue) back("/avis", "Vous pourrez donner votre avis après avoir reçu votre commande.");

  const noteCommande = Number(fd.get("noteCommande"));
  const noteService = Number(fd.get("noteService"));
  const avecLivreur = commande.modeRecuperation === "LIVRAISON";
  const noteLivreur = avecLivreur ? Number(fd.get("noteLivreur")) : null;
  const commentaire = fstr(fd, "commentaire").slice(0, 1000);

  if (!noteValide(noteCommande) || !noteValide(noteService) || (avecLivreur && !noteValide(noteLivreur!))) {
    back("/avis", "Choisissez une note entre 1 et 5 pour chaque critère.");
  }
  if (commentaire.length < 3) back("/avis", "Le commentaire est trop court.");

  await prisma.avis.upsert({
    where: { userId_commandeId: { userId: user.id, commandeId } },
    update: { noteCommande, noteLivreur, noteService, commentaire, date: new Date() },
    create: { userId: user.id, commandeId, noteCommande, noteLivreur, noteService, commentaire },
  });
  revalidatePath("/avis");
  revalidatePath(`/commandes/${commandeId}`);
  back("/avis", "Votre avis a été enregistré. Merci !", "ok");
}

export async function supprimerMonAvis(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const avisId = Number(fd.get("avisId"));
  const avis = await prisma.avis.findFirst({
    where: { id: avisId, userId: user.id },
    select: { id: true, commandeId: true },
  });
  if (!avis) back("/avis", "Avis introuvable.");

  await prisma.avis.delete({ where: { id: avis.id } });
  revalidatePath("/avis");
  revalidatePath(`/commandes/${avis.commandeId}`);
  back("/avis", "Avis supprimé.", "ok");
}

export async function creerReclamation(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const commandeIdRaw = fstr(fd, "commandeId");
  const commandeId = commandeIdRaw ? Number(commandeIdRaw) : null;
  const sujet = fstr(fd, "sujet").slice(0, 120);
  const message = fstr(fd, "message").slice(0, 2000);

  if (sujet.length < 3) back("/reclamations", "Le sujet est trop court.");
  if (message.length < 10) back("/reclamations", "Décrivez votre réclamation plus précisément.");

  if (commandeId) {
    const cmd = await prisma.commande.findFirst({ where: { id: commandeId, userId: user.id }, select: { id: true } });
    if (!cmd) back("/reclamations", "Commande introuvable.");
  }

  await prisma.reclamation.create({
    data: { userId: user.id, commandeId: commandeId || null, sujet, message },
  });
  back("/reclamations", "Réclamation envoyée. Nous vous répondrons dès que possible.", "ok");
}

export async function creerRetour(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const commandeId = Number(fd.get("commandeId"));
  const motif = fstr(fd, "motif").slice(0, 120);
  const details = fstr(fd, "details").slice(0, 2000);

  const owned = await prisma.commande.findFirst({
    where: { id: commandeId, userId: user.id },
    select: { id: true, statut: true },
  });
  if (!owned) back("/retours", "Commande introuvable.");
  if (owned.statut === "ANNULEE") back("/retours", "Impossible de demander un retour pour une commande annulée.");
  if (motif.length < 3) back("/retours", "Indiquez le motif du retour.");

  const existant = await prisma.retour.findFirst({
    where: { commandeId, userId: user.id, statut: { in: ["DEMANDE", "ACCEPTE"] } },
    select: { id: true },
  });
  if (existant) back("/retours", "Une demande de retour est déjà en cours pour cette commande.");

  await prisma.retour.create({
    data: { userId: user.id, commandeId, motif, details: details || null },
  });
  back("/retours", "Demande de retour envoyée.", "ok");
}
