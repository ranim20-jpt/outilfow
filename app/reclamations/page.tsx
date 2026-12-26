import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, STATUTS_RECLAMATION, labelOf } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import Flash from "../components/Flash";
import { creerReclamation } from "../actions/service";

type SP = Promise<Record<string, string | undefined>>;

export default async function ReclamationsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const user = await requireUser(CLIENT_ROLES);
  const [reclamations, commandes] = await Promise.all([
    prisma.reclamation.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
      include: { commande: { select: { id: true } } },
    }),
    prisma.commande.findMany({
      where: { userId: user.id },
      orderBy: { dateCommande: "desc" },
      select: { id: true, dateCommande: true },
      take: 20,
    }),
  ]);

  const commandeId = sp.commande ?? "";

  return (
    <>
      <div className="section-head">
        <div>
          <h1 style={{ marginBottom: ".2rem" }}>Mes réclamations</h1>
          <p className="muted" style={{ margin: 0 }}>Signalez un problème, nous vous répondons ici.</p>
        </div>
        <div className="row" style={{ gap: ".5rem" }}>
          <Link className="btn secondary small" href="/retours">Mes retours</Link>
          <Link className="btn secondary small" href="/avis">Mes avis</Link>
        </div>
      </div>
      <Flash error={sp.error} ok={sp.ok} />

      <form action={creerReclamation} className="stack wide card">
        <h3 style={{ margin: 0 }}>Nouvelle réclamation</h3>
        <label>
          Commande concernée (optionnel)
          <select name="commandeId" defaultValue={commandeId}>
            <option value="">Aucune commande précise</option>
            {commandes.map((c) => (
              <option key={c.id} value={c.id}>
                Commande #{c.id} — {fmtDate(c.dateCommande)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sujet
          <input name="sujet" required maxLength={120} placeholder="Ex. Produit abîmé, retard de livraison..." />
        </label>
        <label>
          Message
          <textarea name="message" required minLength={10} maxLength={2000} rows={4} placeholder="Décrivez le problème..." />
        </label>
        <button className="btn" type="submit">Envoyer la réclamation</button>
      </form>

      <h2>Historique</h2>
      {reclamations.length === 0 ? (
        <p className="card empty">Vous n’avez pas encore envoyé de réclamation.</p>
      ) : (
        <div className="stack wide">
          {reclamations.map((r) => (
            <article key={r.id} className="card" style={{ display: "grid", gap: ".45rem" }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <strong>{r.sujet}</strong>
                <span className={`badge ${r.statut === "RESOLUE" ? "ok" : r.statut === "FERMEE" ? "" : r.statut === "EN_COURS" ? "warn" : "bad"}`}>
                  {labelOf(STATUTS_RECLAMATION, r.statut)}
                </span>
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                {fmtDate(r.date)}{r.commande ? <> · <Link href={`/commandes/${r.commande.id}`}>Commande #{r.commande.id}</Link></> : null}
              </p>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{r.message}</p>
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
