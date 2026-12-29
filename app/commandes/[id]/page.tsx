import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, MODES_PAIEMENT, STATUTS_COMMANDE, STATUTS_LIVRAISON, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import Flash from "../../components/Flash";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

export default async function CommandePage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(CLIENT_ROLES);
  const commande = await prisma.commande.findFirst({
    where: { id: Number(id) || 0, userId: user.id },
    include: {
      lignes: { include: { produit: true }, orderBy: { id: "asc" } },
      historique: { orderBy: { dateChangement: "asc" } },
      livraison: { include: { livreur: true, historique: { orderBy: { dateChangement: "asc" } } } },
      avis: true,
    },
  });
  if (!commande) notFound();

  const l = commande.livraison;
  const evenements: { statut: string; date: Date }[] = [
    { statut: "CONFIRMEE", date: commande.dateCommande },
    ...commande.historique
      .filter((h) => !["EN_ATTENTE", "EN_LIVRAISON", "LIVREE"].includes(h.statut))
      .map((h) => ({ statut: h.statut, date: h.dateChangement })),
    ...(l?.historique ?? [])
      .filter((h) => h.statut === "EN_COURS" || h.statut === "LIVREE")
      .map((h) => ({ statut: h.statut === "EN_COURS" ? "EN_LIVRAISON" : "LIVREE", date: h.dateChangement })),
  ];
  if (commande.paiementStatut === "PAYE" && commande.datePaiement) {
    evenements.push({ statut: "PAYE", date: commande.datePaiement });
  }
  evenements.sort((a, b) => a.date.getTime() - b.date.getTime());
  const dateDe = (statut: string) =>
    evenements.filter((e) => e.statut === statut).map((e) => e.date)[0] ?? null;

  const etapes = [
    { cle: "CONFIRMEE", label: "Confirmée" },
    { cle: "EN_PREPARATION", label: "En préparation" },
    { cle: "PRETE", label: "Prête" },
    ...(commande.modeRecuperation === "LIVRAISON"
      ? [{ cle: "EN_LIVRAISON", label: "En livraison" }, { cle: "LIVREE", label: "Livrée" }]
      : [{ cle: "RETIREE", label: "Retirée" }]),
    { cle: "PAYE", label: "Payée" },
  ].map((e) => ({
    ...e,
    date: e.cle === "RETIREE" ? dateDe("TERMINEE") : dateDe(e.cle),
  }));
  // Pour le retrait, la date de fin ("TERMINEE") vaut aussi pour l'étape Payée si absente
  const derniereComplete = etapes.reduce((acc, e, i) => (e.date ? i : acc), -1);
  return (
    <>
      <p>
        <Link href="/commandes">← Mes commandes</Link>
      </p>
      <h1>Commande #{commande.id}</h1>
      <Flash error={sp.error} ok={sp.ok} />
      <p className="muted">
        Passée le {fmtDate(commande.dateCommande)} · {commande.typeVente === "GROS" ? "Vente en gros" : "Vente au détail"} ·{" "}
        {commande.modeRecuperation === "LIVRAISON" ? "Livraison" : "Retrait en magasin"} ·{" "}
        <span className="badge">{labelOf(STATUTS_COMMANDE, commande.statut)}</span>
      </p>

      <div className="card timeline-card">
        <div className="row space" style={{ alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>Suivi de la commande</h2>
          {commande.statut === "ANNULEE" && <span className="badge bad">Annulée</span>}
        </div>
        {commande.statut === "ANNULEE" ? (
          <p className="muted small" style={{ margin: ".6rem 0 0" }}>Cette commande a été annulée.</p>
        ) : (
          <ol className="timeline-steps">
            {etapes.map((e, i) => (
              <li key={e.cle} className={e.date ? "fait" : i === derniereComplete + 1 ? "encours" : ""}>
                <span className="timeline-dot" />
                <strong>{e.label}</strong>
                <span className="muted small">{e.date ? fmtDate(e.date) : "En attente"}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Produit</th>
              <th>Quantité</th>
              <th>Prix unitaire</th>
              <th>Sous-total</th>
            </tr>
          </thead>
          <tbody>
            {commande.lignes.map((x) => (
              <tr key={x.id}>
                <td>
                  <div className="cell-product" style={{ display: "flex", gap: ".75rem", alignItems: "center" }}>
                    {x.produit.image ? (
                      <img src={x.produit.image} alt={x.produit.nom} loading="lazy" style={{ width: 48, height: 48, objectFit: "contain", borderRadius: 8, border: "1px solid var(--line)", background: "#fff", flex: "0 0 auto" }} />
                    ) : null}
                    <span className="title">{x.produit.nom}</span>
                  </div>
                </td>
                <td>{x.quantite}</td>
                <td>{dt(x.prixUnitaire)}</td>
                <td>{dt(x.sousTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {l && (
        <p className="muted">
          Frais de livraison : {dt(l.fraisLivraison)}
        </p>
      )}
      <p className="total">Total : {dt(commande.total)}</p>

      <div className="card pay-box">
        <h3>Paiement</h3>
        <p style={{ margin: 0 }}>
          Statut :{" "}
          {commande.paiementStatut === "PAYE" ? (
            <span className="badge ok">Payée</span>
          ) : (
            <span className="badge warn">Non payée</span>
          )}
          {commande.modePaiement && (
            <span className="muted small"> · {labelOf(MODES_PAIEMENT, commande.modePaiement)}</span>
          )}
        </p>
        {commande.paiementStatut === "PAYE" ? (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Facture {commande.numeroFacture}
              {commande.datePaiement && ` · payée le ${fmtDate(commande.datePaiement)}`}
            </p>
            <Link className="btn" href={`/commandes/${commande.id}/facture`}>
              Voir / imprimer la facture
            </Link>
          </>
        ) : commande.modePaiement === "EN_LIGNE" && commande.statut !== "ANNULEE" ? (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Votre commande est enregistrée. Réglez-la pour recevoir votre facture.
            </p>
            <Link className="btn" href={`/commandes/${commande.id}/paiement`}>
              Payer maintenant
            </Link>
          </>
        ) : commande.modePaiement === "A_LIVRAISON" ? (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Le paiement se fera à la livraison. Présentez les QR codes au livreur lors de la livraison :
              la facture sera disponible après confirmation du paiement.
            </p>
            <Link className="btn" href={`/commandes/${commande.id}/code-qr`}>
              Voir le code QR à présenter au livreur
            </Link>
          </>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            Le paiement se fera au retrait en magasin. La facture sera disponible après confirmation du paiement.
          </p>
        )}
      </div>

      {(commande.statut === "TERMINEE" || l?.statut === "LIVREE") && (
        <div className="card">
          <h3>Votre avis</h3>
          <p className="muted small" style={{ margin: 0 }}>
            {commande.avis
              ? "Merci ! Vous avez déjà donné votre avis sur cette commande."
              : "Vous avez reçu cette commande : donnez votre avis sur la commande, le livreur et le service."}
          </p>
          <Link className="btn secondary small" href={commande.avis ? "/avis" : `/avis#commande-${commande.id}`}>
            {commande.avis ? "Voir / modifier mon avis" : "Donner mon avis"}
          </Link>
        </div>
      )}

      <div className="card" style={{ display: "grid", gap: ".5rem" }}>
        <h3 style={{ margin: 0 }}>Besoin d'aide ?</h3>
        <p className="muted small" style={{ margin: 0 }}>Un problème avec cette commande ? Faites une réclamation ou demandez un retour.</p>
        <div className="row" style={{ gap: ".5rem" }}>
          <Link className="btn secondary small" href={`/reclamations?commande=${commande.id}`}>Faire une réclamation</Link>
          <Link className="btn secondary small" href={`/retours?commande=${commande.id}`}>Demander un retour</Link>
        </div>
      </div>

      {l && (
        <div className="card">
          <h3>Suivi de la livraison</h3>
          <p>
            Statut : <span className="badge">{labelOf(STATUTS_LIVRAISON, l.statut)}</span>
          </p>
          <p className="muted small">
            Adresse : {l.adresseLivraison}
            {l.ville && `, ${l.ville}`}
            {l.gouvernorat && ` (${l.gouvernorat})`}
            {l.livreur
              ? ` · Livreur : ${l.livreur.prenom} ${l.livreur.nom}`
              : " · En attente d’affectation à un livreur"}
          </p>
          <ul className="timeline">
            {l.historique.map((h) => (
              <li key={h.id}>
                {labelOf(STATUTS_LIVRAISON, h.statut)} <span className="muted small">— {fmtDate(h.dateChangement)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
