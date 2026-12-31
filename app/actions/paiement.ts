"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { numeroFacture } from "@/lib/facture";
import { enregistrerHistoriqueCommande } from "@/lib/historique";
import { envoyerEmailFacture } from "@/lib/email";
import { STRIPE_CURRENCY, montantStripe, stripe } from "@/lib/stripe";
import { back } from "@/lib/utils";

/**
 * Crée une session Stripe Checkout : la carte est saisie sur Stripe, aucune donnée
 * bancaire ne transite ni n'est enregistrée par l'application.
 */
export async function demarrerPaiementStripe(fd: FormData) {
  const user = await requireUser(CLIENT_ROLES);
  const commandeId = Number(fd.get("commandeId"));
  const page = `/commandes/${commandeId}/paiement`;

  const commande = await prisma.commande.findFirst({
    where: { id: commandeId, userId: user.id },
    include: { lignes: { include: { produit: true } }, livraison: true },
  });
  if (!commande) back("/commandes", "Commande introuvable.");
  if (commande.paiementStatut === "PAYE") redirect(`/commandes/${commande.id}/facture`);
  if (commande.statut === "ANNULEE") back(`/commandes/${commande.id}`, "Cette commande est annulée.");
  if (commande.modePaiement !== "EN_LIGNE") {
    back(`/commandes/${commande.id}`, "Cette commande se règle à la livraison ou au retrait.");
  }

  let s: Stripe;
  try {
    s = stripe();
  } catch (e) {
    back(page, e instanceof Error ? e.message : "Le paiement en ligne n'est pas configuré.");
  }

  const origin = (await headers()).get("origin") || process.env.APP_URL || "http://localhost:3000";
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = commande.lignes.map((l) => ({
    quantity: l.quantite,
    price_data: {
      currency: STRIPE_CURRENCY,
      unit_amount: montantStripe(l.prixUnitaire),
      product_data: {
        name: l.produit.nom,
        description: `Code article : ${l.produit.codeStq}`,
      },
    },
  }));
  if (commande.livraison) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: STRIPE_CURRENCY,
        unit_amount: montantStripe(commande.livraison.fraisLivraison),
        product_data: { name: "Frais de livraison" },
      },
    });
  }

  let url: string;
  try {
    const session = await s.checkout.sessions.create({
      mode: "payment",
      locale: "fr",
      customer_email: user.email,
      client_reference_id: String(commande.id),
      line_items: lineItems,
      success_url: `${origin}/commandes/${commande.id}/paiement/retour?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/commandes/${commande.id}/paiement?error=${encodeURIComponent("Paiement annulé. Vous pouvez réessayer.")}`,
      metadata: { commandeId: String(commande.id), userId: String(user.id) },
      payment_intent_data: { metadata: { commandeId: String(commande.id) } },
    });
    if (!session.url) back(page, "Le service de paiement n'a pas renvoyé d'URL de paiement.");
    url = session.url;
    await prisma.commande.update({
      where: { id: commande.id },
      data: { stripeSessionId: session.id },
    });
  } catch (e) {
    const detail = e instanceof Error ? e.message : "impossible de créer la session de paiement.";
    const conseil = /Invalid currency/i.test(detail)
      ? ` Changez la devise de paiement dans .env (ex. "eur" ou "usd").`
      : "";
    back(page, `Paiement impossible : ${detail}.${conseil}`);
  }
  redirect(url);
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
  const mail = await envoyerEmailFacture(commande.id);
  back(
    "/admin/commandes",
    mail.sent
      ? `Commande #${commande.id} marquée comme payée. Facture envoyée au client.`
      : `Commande #${commande.id} marquée comme payée, mais la facture n’a pas pu être envoyée : ${mail.reason ?? "raison inconnue"}.`,
    "ok",
  );
}

/** Permet à l'administrateur de réenvoyer une facture déjà générée au client. */
export async function renvoyerFacture(fd: FormData) {
  await requireUser(["ADMIN"]);
  const commandeId = Number(fd.get("commandeId"));
  const commande = await prisma.commande.findUnique({
    where: { id: commandeId },
    include: { user: true },
  });
  if (!commande) back("/admin/commandes", "Commande introuvable.");
  if (commande.paiementStatut !== "PAYE" || !commande.numeroFacture) {
    back("/admin/commandes", "Cette commande n’a pas encore de facture payée.");
  }
  const mail = await envoyerEmailFacture(commande.id);
  back(
    "/admin/commandes",
    mail.sent
      ? `Facture ${commande.numeroFacture} envoyée à ${commande.user.email}.`
      : `Envoi de la facture ${commande.numeroFacture} impossible : ${mail.reason ?? "raison inconnue"}.`,
    mail.sent ? "ok" : "error",
  );
}
