import Stripe from "stripe";

/** Le dinar tunisien a 3 décimales chez Stripe (millimes). */
export const STRIPE_CURRENCY = "tnd";

export function montantStripe(montantDt: number): number {
  return Math.round(montantDt * 1000);
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

let instance: Stripe | null = null;

export function stripe(): Stripe {
  const cle = process.env.STRIPE_SECRET_KEY;
  if (!cle) {
    throw new Error("STRIPE_SECRET_KEY n'est pas configurée dans le fichier .env.");
  }
  if (!instance) instance = new Stripe(cle);
  return instance;
}
