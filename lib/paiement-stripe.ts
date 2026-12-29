import { prisma } from "@/lib/db";
import { numeroFacture } from "@/lib/facture";
import { enregistrerHistoriqueCommande } from "@/lib/historique";
import { envoyerEmailFacture } from "@/lib/email";
import { montantStripe } from "@/lib/stripe";

type Confirmation = {
  sessionId: string;
  paymentIntentId?: string | null;
  commandeId: number;
  amountTotal?: number | null;
};

/**
 * Valide un paiement Stripe une seule fois (appelé par la page de retour et le webhook).
 * Vérifie que la session correspond bien à la commande et au montant attendu.
 */
export async function confirmerPaiementStripe({
  sessionId,
  paymentIntentId,
  commandeId,
  amountTotal,
}: Confirmation): Promise<{ ok: boolean; raison?: string; commandeId?: number }> {
  const commande = await prisma.commande.findUnique({ where: { id: commandeId } });
  if (!commande) return { ok: false, raison: "Commande introuvable." };
  if (commande.modePaiement !== "EN_LIGNE") {
    return { ok: false, raison: "Cette commande ne se règle pas en ligne." };
  }
  if (commande.stripeSessionId && commande.stripeSessionId !== sessionId) {
    return { ok: false, raison: "Session de paiement différente de celle de la commande." };
  }
  if (amountTotal != null && amountTotal !== montantStripe(commande.total)) {
    return { ok: false, raison: "Le montant payé ne correspond pas à la commande." };
  }
  if (commande.paiementStatut === "PAYE") {
    return { ok: true, commandeId: commande.id };
  }

  const datePaiement = new Date();
  await prisma.commande.update({
    where: { id: commande.id },
    data: {
      paiementStatut: "PAYE",
      datePaiement,
      numeroFacture: commande.numeroFacture ?? numeroFacture(commande.id, datePaiement),
      stripeSessionId: sessionId,
      stripePaymentIntentId: paymentIntentId ?? null,
    },
  });
  await enregistrerHistoriqueCommande(prisma, commande.id, "PAYE", datePaiement);
  await envoyerEmailFacture(commande.id).catch(() => null);
  return { ok: true, commandeId: commande.id };
}
