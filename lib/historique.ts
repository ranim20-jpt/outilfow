import type { Prisma } from "@prisma/client";

/** Ajoute un événement daté à la timeline d'une commande. */
export async function enregistrerHistoriqueCommande(
  tx: Prisma.TransactionClient,
  commandeId: number,
  statut: string,
  dateChangement: Date = new Date(),
) {
  await tx.historiqueCommande.create({ data: { commandeId, statut, dateChangement } });
}
