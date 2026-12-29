import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { confirmerPaiementStripe } from "@/lib/paiement-stripe";

export const runtime = "nodejs";

/** Confirme les paiements même si le client ferme l'onglet avant le retour. */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !signature) {
    return NextResponse.json({ error: "Service de confirmation non configuré." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await req.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "Signature de paiement invalide." }, { status: 400 });
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    const commandeId = Number(session.client_reference_id ?? session.metadata?.commandeId);
    if (session.payment_status === "paid" && commandeId) {
      await confirmerPaiementStripe({
        sessionId: session.id,
        paymentIntentId:
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : (session.payment_intent?.id ?? null),
        commandeId,
        amountTotal: session.amount_total,
      });
    }
  }

  return NextResponse.json({ received: true });
}
