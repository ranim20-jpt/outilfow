import Stripe from "stripe";

/**
 * Devise acceptée par le compte Stripe. Par défaut `tnd` (3 décimales / millimes),
 * mais un compte Stripe de test peut ne pas la supporter : dans ce cas, définir
 * STRIPE_CURRENCY="eur" ou "usd" dans .env.
 */
export const STRIPE_CURRENCY = (process.env.STRIPE_CURRENCY || "tnd").toLowerCase();

const TROIS_DECIMALES = new Set(["tnd", "bhd", "jod", "kwd", "omr"]);

export function montantStripe(montantDt: number): number {
  return Math.round(montantDt * (TROIS_DECIMALES.has(STRIPE_CURRENCY) ? 1000 : 100));
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

let instance: Stripe | null = null;

export function stripe(): Stripe {
  const cle = process.env.STRIPE_SECRET_KEY;
  if (!cle) {
    throw new Error("Le paiement en ligne n'est pas configuré dans le fichier .env.");
  }
  if (!instance) instance = new Stripe(cle);
  return instance;
}
