import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import Flash from "../components/Flash";
import { supprimerMonAvis } from "../actions/service";

type SP = Promise<Record<string, string | undefined>>;

function Stars({ note }: { note: number }) {
  return <span className="stars" aria-label={`${note} sur 5`}>{"★".repeat(note)}{"☆".repeat(5 - note)}</span>;
}

export default async function MesAvisPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const user = await requireUser(CLIENT_ROLES);
  const avis = await prisma.avis.findMany({
    where: { userId: user.id },
    orderBy: { date: "desc" },
    include: { produit: { select: { id: true, nom: true, prixDetail: true } } },
  });

  return (
    <>
      <div className="section-head">
        <div>
          <h1 style={{ marginBottom: ".2rem" }}>Mes avis</h1>
          <p className="muted" style={{ margin: 0 }}>Les avis que vous avez laissés sur les produits.</p>
        </div>
        <div className="row" style={{ gap: ".5rem" }}>
          <Link className="btn secondary small" href="/reclamations">Mes réclamations</Link>
          <Link className="btn secondary small" href="/retours">Mes retours</Link>
        </div>
      </div>
      <Flash error={sp.error} ok={sp.ok} />

      {avis.length === 0 ? (
        <p className="card empty">
          Vous n’avez pas encore laissé d’avis. Ouvrez un <Link href="/produits">produit</Link> pour donner votre avis.
        </p>
      ) : (
        <div className="stack wide">
          {avis.map((a) => (
            <article key={a.id} className="card" style={{ display: "grid", gap: ".45rem" }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <Link href={`/produits/${a.produitId}`}><strong>{a.produit.nom}</strong></Link>
                  <span className="muted small"> · {dt(a.produit.prixDetail)}</span>
                </div>
                <Stars note={a.note} />
              </div>
              <p className="muted small" style={{ margin: 0 }}>{fmtDate(a.date)}</p>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{a.commentaire}</p>
              <div className="row" style={{ gap: ".5rem" }}>
                <Link className="btn secondary small" href={`/produits/${a.produitId}`}>Voir le produit</Link>
                <form action={supprimerMonAvis}>
                  <input type="hidden" name="produitId" value={a.produitId} />
                  <button className="btn danger small" type="submit">Supprimer</button>
                </form>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
