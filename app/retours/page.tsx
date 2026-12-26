import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, STATUTS_RETOUR, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import Flash from "../components/Flash";
import { creerRetour } from "../actions/service";

type SP = Promise<Record<string, string | undefined>>;

export default async function RetoursPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const user = await requireUser(CLIENT_ROLES);
  const [retours, commandes] = await Promise.all([
    prisma.retour.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
      include: { commande: { select: { id: true, dateCommande: true, total: true } } },
    }),
    prisma.commande.findMany({
      where: { userId: user.id, statut: { not: "ANNULEE" } },
      orderBy: { dateCommande: "desc" },
      select: { id: true, dateCommande: true, total: true },
      take: 20,
    }),
  ]);

  const commandeId = sp.commande ?? "";

  return (
    <>
      <div className="section-head">
        <div>
          <h1 style={{ marginBottom: ".2rem" }}>Mes retours</h1>
          <p className="muted" style={{ margin: 0 }}>Demandez le retour d’une commande.</p>
        </div>
        <div className="row" style={{ gap: ".5rem" }}>
          <Link className="btn secondary small" href="/reclamations">Mes réclamations</Link>
          <Link className="btn secondary small" href="/avis">Mes avis</Link>
        </div>
      </div>
      <Flash error={sp.error} ok={sp.ok} />

      <form action={creerRetour} className="stack wide card">
        <h3 style={{ margin: 0 }}>Nouvelle demande de retour</h3>
        <label>
          Commande
          <select name="commandeId" defaultValue={commandeId} required>
            <option value="">Choisir une commande…</option>
            {commandes.map((c) => (
              <option key={c.id} value={c.id}>
                Commande #{c.id} — {fmtDate(c.dateCommande)} — {dt(c.total)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Motif
          <select name="motif" required defaultValue="">
            <option value="" disabled>Choisir un motif…</option>
            <option value="Produit défectueux">Produit défectueux</option>
            <option value="Produit non conforme">Produit non conforme</option>
            <option value="Erreur de commande">Erreur de commande</option>
            <option value="Produit endommagé à la livraison">Produit endommagé à la livraison</option>
            <option value="Autre">Autre</option>
          </select>
        </label>
        <label>
          Détails (optionnel)
          <textarea name="details" maxLength={2000} rows={4} placeholder="Précisez le problème si besoin..." />
        </label>
        <button className="btn" type="submit">Envoyer la demande</button>
      </form>

      <h2>Historique</h2>
      {retours.length === 0 ? (
        <p className="card empty">Vous n’avez pas encore demandé de retour.</p>
      ) : (
        <div className="stack wide">
          {retours.map((r) => (
            <article key={r.id} className="card" style={{ display: "grid", gap: ".45rem" }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <strong>Retour — commande #{r.commandeId}</strong>
                <span className={`badge ${r.statut === "ACCEPTE" || r.statut === "TERMINE" ? "ok" : r.statut === "REFUSE" ? "bad" : "warn"}`}>
                  {labelOf(STATUTS_RETOUR, r.statut)}
                </span>
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                {fmtDate(r.date)} · <Link href={`/commandes/${r.commande.id}`}>Voir la commande</Link> · {dt(r.commande.total)}
              </p>
              <p style={{ margin: 0 }}><strong>Motif :</strong> {r.motif}</p>
              {r.details && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{r.details}</p>}
              {r.reponse && (
                <div className="flash ok" style={{ margin: 0 }}>
                  <strong>Réponse OutilFlow :</strong> {r.reponse}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
