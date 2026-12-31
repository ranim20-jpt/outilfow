"use server";

import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { envoyerEmailFacture } from "@/lib/email";
import { changerStatutLivraison } from "@/lib/livraison";
import { contenuQrLigne } from "@/lib/qr";
import { back, fstr } from "@/lib/utils";

type Scan = { code: string; heure: string };

/** Enregistre un QR code scanné par le livreur et clôture la livraison si tous les articles sont scannés. */
export async function enregistrerScanQr(fd: FormData) {
  const livreur = await requireUser(["LIVREUR"]);
  const livraisonId = Number(fd.get("livraisonId"));
  const code = fstr(fd, "code");

  const l = await prisma.livraison.findUnique({
    where: { id: livraisonId },
    include: { commande: { include: { lignes: { include: { produit: true } } } } },
  });
  if (!l) back("/livreur", "Livraison introuvable.");
  // Si la livraison n'est pas encore affectée, le scan la prend en charge automatiquement.
  if (l.livreurId !== null && l.livreurId !== livreur.id) {
    back("/livreur", "Cette livraison est affectée à un autre livreur.");
  }
  if (l.livreurId === null) {
    const r = await prisma.livraison.updateMany({
      where: { id: livraisonId, livreurId: null },
      data: { livreurId: livreur.id, dateAffectation: new Date() },
    });
    if (r.count !== 1) back("/livreur", "Cette livraison vient d’être prise par un autre livreur.");
  }
  if (l.statut === "LIVREE" || l.statut === "ECHEC") back("/livreur", "Cette livraison est déjà terminée.");

  const attendus = l.commande.lignes.map((x) =>
    contenuQrLigne({ commandeId: l.commandeId, ligneId: x.id, codeStq: x.produit.codeStq }),
  );
  if (attendus.length === 0) back("/livreur", "Aucun article à scanner pour cette livraison.");
  if (!attendus.includes(code)) {
    back("/livreur", "Code QR non reconnu pour cette livraison.");
  }

  let scannes: Scan[] = [];
  try {
    const parsed = l.codesScannes ? JSON.parse(l.codesScannes) : [];
    if (Array.isArray(parsed)) scannes = parsed as Scan[];
  } catch {
    scannes = [];
  }
  if (!scannes.some((s) => s.code === code)) {
    scannes.push({ code, heure: new Date().toISOString() });
  }

  const complet = attendus.every((attendu) => scannes.some((s) => s.code === attendu));
  await prisma.livraison.update({
    where: { id: l.id },
    data: { codesScannes: JSON.stringify(scannes), datePreuve: new Date() },
  });

  if (complet) {
    let commandeId: number;
    try {
      commandeId = await prisma.$transaction((tx) => changerStatutLivraison(tx, l.id, "LIVREE"));
    } catch (e) {
      back("/livreur", e instanceof Error ? e.message : "Erreur lors de la clôture.");
    }
    const mail = await envoyerEmailFacture(commandeId).catch((e) => ({
      sent: false as const,
      reason: e instanceof Error ? e.message : "Erreur e-mail",
    }));
    back(
      "/livreur",
      mail.sent
        ? "Tous les QR codes ont été scannés : livraison confirmée et facture envoyée au client."
        : `Tous les QR codes ont été scannés : livraison confirmée, mais l’e-mail de facture n’a pas pu être envoyé (${mail.reason ?? "raison inconnue"}).`,
      "ok",
    );
  }
  back(
    "/livreur",
    `QR code enregistré (${scannes.length} / ${attendus.length} articles scannés).`,
    "ok",
  );
}
