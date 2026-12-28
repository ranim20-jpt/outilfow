import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, MODES_PAIEMENT, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import Flash from "../../../components/Flash";
import { demarrerPaiementStripe } from "../../../actions/paiement";
import { stripeConfigured } from "@/lib/stripe";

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

        <div className="stack card">
          <h2 style={{ margin: 0 }}>Paiement sécurisé par Stripe</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Vos données de carte sont saisies directement sur la page sécurisée de Stripe : elles ne
            transitent pas par ce site et ne sont jamais enregistrées. Votre facture est générée et
            envoyée par e-mail dès confirmation du paiement.
          </p>
          {stripeConfigured() ? (
            <>
              <form action={demarrerPaiementStripe}>
                <input type="hidden" name="commandeId" value={commande.id} />
                <button className="btn" type="submit">
                  Payer {dt(commande.total)} avec Stripe
                </button>
              </form>
              {process.env.NODE_ENV !== "production" && (
                <p className="muted small" style={{ margin: 0 }}>
                  Mode test Stripe : utilisez la carte <code>4242 4242 4242 4242</code>, une date
                  future et n’importe quel code de sécurité.
                </p>
              )}
            </>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              Le paiement en ligne n’est pas encore configuré sur cette installation. Ajoutez votre
              clé <code>STRIPE_SECRET_KEY</code> dans le fichier <code>.env</code>, puis redémarrez
              le serveur.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
