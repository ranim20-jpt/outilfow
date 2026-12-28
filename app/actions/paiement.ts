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
    back(page, e instanceof Error ? e.message : "Stripe n'est pas configuré.");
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
    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    if (commande.remisePromo > 0) {
      const coupon = await s.coupons.create({
        duration: "once",
        currency: STRIPE_CURRENCY,
        amount_off: montantStripe(commande.remisePromo),
        name: `Code promo commande #${commande.id}`,
      });
      discounts = [{ coupon: coupon.id }];
    }

    const session = await s.checkout.sessions.create({
      mode: "payment",
      locale: "fr",
      customer_email: user.email,
      client_reference_id: String(commande.id),
      line_items: lineItems,
      discounts,
      success_url: `${origin}/commandes/${commande.id}/paiement/retour?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/commandes/${commande.id}/paiement?error=${encodeURIComponent("Paiement annulé. Vous pouvez réessayer.")}`,
      metadata: { commandeId: String(commande.id), userId: String(user.id) },
      payment_intent_data: { metadata: { commandeId: String(commande.id) } },
    });
    if (!session.url) back(page, "Stripe n'a pas renvoyé d'URL de paiement.");
    url = session.url;
    await prisma.commande.update({
      where: { id: commande.id },
      data: { stripeSessionId: session.id },
    });
  } catch (e) {
    const detail = e instanceof Error ? e.message : "impossible de créer la session de paiement.";
    const conseil = /Invalid currency/i.test(detail)
      ? ` Changez STRIPE_CURRENCY dans .env (ex. "eur" ou "usd") pour ce compte Stripe.`
      : "";
    back(page, `Stripe : ${detail}.${conseil}`);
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
  await envoyerEmailFacture(commande.id).catch(() => null);
  back("/admin/commandes", `Commande #${commande.id} marquée comme payée. Facture envoyée au client.`, "ok");
}
