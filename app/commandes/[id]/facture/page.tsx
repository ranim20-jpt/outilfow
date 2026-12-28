import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, ENTREPRISE, MODES_PAIEMENT, TVA_TAUX, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import { montantHT } from "@/lib/facture";
import { contenuQrLigne, qrSvg } from "@/lib/qr";
import Flash from "../../../components/Flash";
import PrintButton from "../../../components/PrintButton";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

const dateLongue = (d: Date) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(d);

export default async function FacturePage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser([...CLIENT_ROLES, "ADMIN"]);
  const estAdmin = user.role === "ADMIN";

  const commande = await prisma.commande.findUnique({
    where: { id: Number(id) || 0 },
    include: {
      user: true,
      lignes: { include: { produit: true }, orderBy: { id: "asc" } },
      livraison: true,
      codePromo: true,
    },
  });
  if (!commande) notFound();
  if (!estAdmin && commande.userId !== user.id) notFound();

  if (commande.paiementStatut !== "PAYE" || !commande.numeroFacture) {
    redirect(
      estAdmin
        ? `/admin/commandes?error=${encodeURIComponent("Cette commande n’est pas encore payée.")}`
        : `/commandes/${commande.id}?error=${encodeURIComponent("La facture est disponible après paiement.")}`,
    );
  }

  const sousTotal = commande.lignes.reduce((s, l) => s + l.sousTotal, 0);
  const frais = commande.livraison?.fraisLivraison ?? 0;
  const totalTTC = commande.total;
  const totalHT = montantHT(totalTTC);
  const tva = Math.round((totalTTC - totalHT) * 1000) / 1000;
  const datePaiement = commande.datePaiement ?? commande.dateCommande;
  const qrParLigne = new Map<number, string>();
  await Promise.all(
    commande.lignes.map(async (l) => {
      const texte = contenuQrLigne({
        commandeId: commande.id,
        ligneId: l.id,
        codeStq: l.produit.codeStq,
      });
      qrParLigne.set(l.id, await qrSvg(texte, 68));
    }),
  );

  return (
    <>
      <div className="invoice-actions no-print">
        <Link href={estAdmin ? "/admin/commandes" : `/commandes/${commande.id}`}>
          ← {estAdmin ? "Commandes" : `Commande #${commande.id}`}
        </Link>
        <PrintButton />
      </div>
      <Flash error={sp.error} ok={sp.ok} />

      <article className="facture">
        <header className="facture-head">
          <div>
            <h1>{ENTREPRISE.nom}</h1>
            <p className="muted small" style={{ margin: 0 }}>
              {ENTREPRISE.adresse}
              <br />
              Tél. {ENTREPRISE.telephone} · {ENTREPRISE.email}
            </p>
          </div>
          <div className="facture-id">
            <strong>FACTURE</strong>
            <span>{commande.numeroFacture}</span>
            <span className="muted small">{dateLongue(datePaiement)}</span>
          </div>
        </header>

        <section className="facture-parties">
          <div>
            <span className="facture-label">Client</span>
            <strong>
              {commande.user.prenom} {commande.user.nom}
            </strong>
            {commande.user.raisonSociale && <div>{commande.user.raisonSociale}</div>}
            {commande.user.matriculeFiscale && (
              <div className="muted small">Matricule fiscal : {commande.user.matriculeFiscale}</div>
            )}
            <div className="muted small">{commande.user.email}</div>
            {commande.user.telephone && <div className="muted small">{commande.user.telephone}</div>}
            {commande.user.adresse && <div className="muted small">{commande.user.adresse}</div>}
          </div>
          <div>
            <span className="facture-label">Commande</span>
            <div>N° #{commande.id}</div>
            <div className="muted small">Passée le {fmtDate(commande.dateCommande)}</div>
            <div className="muted small">
              {commande.modeRecuperation === "LIVRAISON" ? "Livraison à domicile" : "Retrait en magasin"}
            </div>
            {commande.livraison && (
              <div className="muted small">
                {commande.livraison.adresseLivraison}
                {commande.livraison.ville && `, ${commande.livraison.ville}`}
                {commande.livraison.gouvernorat && ` (${commande.livraison.gouvernorat})`}
              </div>
            )}
            <div className="muted small">
              Paiement : {labelOf(MODES_PAIEMENT, commande.modePaiement ?? "")}
            </div>
          </div>
        </section>

        <table className="facture-table">
          <thead>
            <tr>
              <th>Désignation</th>
              <th>Code</th>
              <th className="num">Qté</th>
              <th className="num">Prix unitaire</th>
              <th className="num">Montant</th>
              <th className="facture-qr-th">QR produit</th>
            </tr>
          </thead>
          <tbody>
            {commande.lignes.map((l) => (
              <tr key={l.id}>
                <td>
                  <div style={{ display: "flex", gap: ".6rem", alignItems: "center" }}>
                    {l.produit.image ? (
                      <img src={l.produit.image} alt={l.produit.nom} style={{ width: 40, height: 40, objectFit: "contain", borderRadius: 6, border: "1px solid #ddd", background: "#fff", flex: "0 0 auto" }} />
                    ) : null}
                    <div>
                      {l.produit.nom}
                      <div className="muted small">{l.produit.unite}</div>
                    </div>
                  </div>
                </td>
                <td>{l.produit.codeStq}</td>
                <td className="num">{l.quantite}</td>
                <td className="num">{dt(l.prixUnitaire)}</td>
                <td className="num">{dt(l.sousTotal)}</td>
                <td className="facture-qr-cell">
                  <div
                    className="facture-qr"
                    dangerouslySetInnerHTML={{ __html: qrParLigne.get(l.id) ?? "" }}
                  />
                  <span className="muted small">à scanner</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="facture-totaux">
          <div>
            <span>Sous-total articles</span>
            <span>{dt(sousTotal)}</span>
          </div>
          {commande.remisePromo > 0 && (
            <div className="promo-line">
              <span>Remise code promo {commande.codePromo ? `(${commande.codePromo.code})` : ""}</span>
              <span>-{dt(commande.remisePromo)}</span>
            </div>
          )}
          {frais > 0 && (
            <div>
              <span>Frais de livraison</span>
              <span>{dt(frais)}</span>
            </div>
          )}
          <div>
            <span>Total HT</span>
            <span>{dt(totalHT)}</span>
          </div>
          <div>
            <span>TVA {Math.round(TVA_TAUX * 100)} % (incluse)</span>
            <span>{dt(tva)}</span>
          </div>
          <div className="facture-total">
            <span>Total TTC payé</span>
            <span>{dt(totalTTC)}</span>
          </div>
        </div>

        <div className="facture-signature">
          <div className="facture-signature-box">
            <span className="facture-label">Signature et cachet</span>
            <div className="facture-signature-name">{ENTREPRISE.nom}</div>
            <div className="facture-signature-line" />
            <span className="muted small">Quincaillerie Bochtiba</span>
          </div>
        </div>

        <footer className="facture-foot">
          <p>Merci de votre confiance.</p>
          <p className="muted small">
            Facture acquittée le {fmtDate(datePaiement)}. Document généré automatiquement par OutilFlow.
          </p>
        </footer>
      </article>
    </>
  );
}
