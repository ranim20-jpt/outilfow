import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, MODES_PAIEMENT, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import Flash from "../../../components/Flash";
import { payerCommande } from "../../../actions/paiement";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

export default async function PaiementPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(CLIENT_ROLES);
  const commande = await prisma.commande.findFirst({
    where: { id: Number(id) || 0, userId: user.id },
    include: {
      lignes: { include: { produit: true }, orderBy: { id: "asc" } },
      livraison: true,
    },
  });
  if (!commande) notFound();
  if (commande.paiementStatut === "PAYE") redirect(`/commandes/${commande.id}/facture`);
  if (commande.statut === "ANNULEE") {
    redirect(`/commandes/${commande.id}?error=${encodeURIComponent("Cette commande est annulée.")}`);
  }
  if (commande.modePaiement !== "EN_LIGNE") {
    redirect(
      `/commandes/${commande.id}?error=${encodeURIComponent(
        "Cette commande se règle à la livraison ou au retrait.",
      )}`,
    );
  }

  const sousTotal = commande.lignes.reduce((s, l) => s + l.sousTotal, 0);

  return (
    <>
      <p>
        <Link href={`/commandes/${commande.id}`}>← Commande #{commande.id}</Link>
      </p>
      <h1>Paiement de la commande #{commande.id}</h1>
      <Flash error={sp.error} ok={sp.ok} />

      <div className="two">
        <div className="card stack" style={{ gap: ".6rem" }}>
          <h2 style={{ margin: 0 }}>Récapitulatif</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Passée le {fmtDate(commande.dateCommande)} ·{" "}
            {commande.modeRecuperation === "LIVRAISON" ? "Livraison à domicile" : "Retrait en magasin"}
          </p>
          <div className="pay-summary">
            <div>
              <span>Articles</span>
              <span>{dt(sousTotal)}</span>
            </div>
            {commande.livraison && (
              <div>
                <span>Frais de livraison</span>
                <span>{dt(commande.livraison.fraisLivraison)}</span>
              </div>
            )}
            <div className="pay-total">
              <span>Total à payer</span>
              <span>{dt(commande.total)}</span>
            </div>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Mode de paiement : {labelOf(MODES_PAIEMENT, commande.modePaiement ?? "")}
          </p>
        </div>

        <form action={payerCommande} className="stack card">
          <h2 style={{ margin: 0 }}>Carte bancaire</h2>
          <input type="hidden" name="commandeId" value={commande.id} />
          <label>
            Titulaire de la carte
            <input name="titulaire" placeholder="Nom et prénom" autoComplete="cc-name" required />
          </label>
          <label>
            Numéro de carte
            <input
              name="numero"
              placeholder="4242 4242 4242 4242"
              inputMode="numeric"
              autoComplete="cc-number"
              maxLength={23}
              required
            />
          </label>
          <div className="row">
            <label>
              Expiration
              <input
                name="expiration"
                placeholder="MM/AA"
                inputMode="numeric"
                autoComplete="cc-exp"
                maxLength={5}
                required
              />
            </label>
            <label>
              Code de sécurité
              <input
                name="cvv"
                placeholder="123"
                inputMode="numeric"
                autoComplete="cc-csc"
                maxLength={4}
                required
              />
            </label>
          </div>
          <button className="btn" type="submit">
            Payer {dt(commande.total)}
          </button>
          <p className="muted small" style={{ margin: 0 }}>
            Paiement de démonstration : aucune transaction réelle n’est effectuée et aucune donnée de
            carte n’est enregistrée. Votre facture est générée dès la validation.
          </p>
        </form>
      </div>
    </>
  );
}
