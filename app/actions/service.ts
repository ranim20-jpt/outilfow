"use server";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { back, fstr } from "@/lib/utils";

export async function laisserAvis(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const produitId = Number(fd.get("produitId"));
  const note = Number(fd.get("note"));
  const commentaire = fstr(fd, "commentaire").slice(0, 1000);
  const retour = `/produits/${produitId}`;

  const produit = await prisma.produit.findUnique({ where: { id: produitId }, select: { id: true, actif: true } });
  if (!produit || !produit.actif) back("/produits", "Produit introuvable.");
  if (!Number.isInteger(note) || note < 1 || note > 5) back(retour, "Choisissez une note entre 1 et 5.");
  if (commentaire.length < 3) back(retour, "Le commentaire est trop court.");

  await prisma.avis.upsert({
    where: { userId_produitId: { userId: user.id, produitId } },
    update: { note, commentaire, date: new Date() },
    create: { userId: user.id, produitId, note, commentaire },
  });
  back(retour, "Votre avis a été enregistré. Merci !", "ok");
}

export async function supprimerMonAvis(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const produitId = Number(fd.get("produitId"));
  await prisma.avis.deleteMany({ where: { userId: user.id, produitId } });
  back(`/produits/${produitId}`, "Avis supprimé.", "ok");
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
