import type Stripe from "stripe";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { stripe } from "@/lib/stripe";
import { confirmerPaiementStripe } from "@/lib/paiement-stripe";
import { back } from "@/lib/utils";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

/** Retour depuis Stripe Checkout : vérifie la session puis confirme le paiement. */
export default async function RetourPaiementPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(CLIENT_ROLES);
  const commande = await prisma.commande.findFirst({
    where: { id: Number(id) || 0, userId: user.id },
  });
  if (!commande) notFound();
  if (commande.paiementStatut === "PAYE") redirect(`/commandes/${commande.id}/facture`);

  const page = `/commandes/${commande.id}/paiement`;
  const sessionId = sp.session_id;
  if (!sessionId) back(page, "Session de paiement introuvable.");

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe().checkout.sessions.retrieve(sessionId);
  } catch {
    back(page, "Impossible de vérifier le paiement auprès de Stripe.");
  }

  if (
    session.client_reference_id !== String(commande.id) ||
    session.metadata?.commandeId !== String(commande.id)
  ) {
    back(page, "Cette session de paiement ne correspond pas à la commande.");
  }
  if (session.payment_status !== "paid") {
    back(page, "Le paiement n'a pas été confirmé par Stripe.");
  }

  const resultat = await confirmerPaiementStripe({
    sessionId: session.id,
    paymentIntentId:
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : (session.payment_intent?.id ?? null),
    commandeId: commande.id,
    amountTotal: session.amount_total,
  });
  if (!resultat.ok) back(page, resultat.raison ?? "Paiement non confirmé.");

  redirect(
    `/commandes/${commande.id}/facture?ok=${encodeURIComponent(
      "Paiement Stripe accepté. Votre facture est prête et a été envoyée par e-mail.",
    )}`,
  );
}
