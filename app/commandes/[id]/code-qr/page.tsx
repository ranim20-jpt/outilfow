import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, MODES_PAIEMENT, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import { contenuQrLigne, qrSvg } from "@/lib/qr";
import { back } from "@/lib/utils";
import Flash from "../../../components/Flash";
import PrintButton from "../../../components/PrintButton";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

/** QR codes remis immédiatement au client qui choisit le paiement à la livraison. */
export default async function CodeQrCommandePage({ params, searchParams }: Props) {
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
  if (commande.statut === "ANNULEE") back(`/commandes/${commande.id}`, "Cette commande est annulée.");
  if (commande.modePaiement !== "A_LIVRAISON") redirect(`/commandes/${commande.id}`);

  const articles = await Promise.all(
    commande.lignes.map(async (l) => ({
      ...l,
      code: contenuQrLigne({
        commandeId: commande.id,
        ligneId: l.id,
        codeStq: l.produit.codeStq,
      }),
      svg: await qrSvg(
        contenuQrLigne({
          commandeId: commande.id,
          ligneId: l.id,
          codeStq: l.produit.codeStq,
        }),
        120,
      ),
    })),
  );

  return (
    <>
      <p>
        <Link href={`/commandes/${commande.id}`}>← Commande #{commande.id}</Link>
      </p>
      <Flash error={sp.error} ok={sp.ok} />
      <div className="section-head">
        <div>
          <h1 style={{ marginBottom: ".2rem" }}>Code QR de livraison — Commande #{commande.id}</h1>
          <p className="muted" style={{ margin: 0 }}>
            Passée le {fmtDate(commande.dateCommande)} · {labelOf(MODES_PAIEMENT, commande.modePaiement ?? "")} ·
            Total : {dt(commande.total)}
          </p>
        </div>
        <PrintButton />
      </div>

      <div className="card stack" style={{ maxWidth: 900, gap: ".6rem", borderColor: "var(--accent)" }}>
        <strong>À présenter au livreur lors de la livraison</strong>
        <p className="muted small" style={{ margin: 0 }}>
          Le livreur scanne le QR code de chaque article (ou saisit le code affiché sous chaque image)
          au moment de vous livrer et d’encaisser le paiement. Votre facture sera ensuite générée et
          envoyée par e-mail. Conservez cette page ou imprimez-la.
        </p>
      </div>

      <div className="stack" style={{ maxWidth: 900 }}>
        {articles.map((a) => (
          <article key={a.id} className="card" style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}>
            <div
              style={{ background: "#fff", padding: 8, borderRadius: 8, border: "1px solid var(--line)", flex: "0 0 auto" }}
              dangerouslySetInnerHTML={{ __html: a.svg }}
            />
            <div style={{ flex: "1 1 260px", display: "grid", gap: ".35rem" }}>
              <strong>{a.produit.nom}</strong>
              <span className="muted small">
                Quantité : {a.quantite} · Code article : {a.produit.codeStq}
              </span>
              <code className="small" style={{ wordBreak: "break-all" }}>{a.code}</code>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
