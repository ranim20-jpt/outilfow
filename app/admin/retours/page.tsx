import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { STATUTS_RETOUR, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import AdminNav from "../../components/AdminNav";
import Flash from "../../components/Flash";
import { repondreRetour } from "../../actions/admin";

type SP = Promise<Record<string, string | undefined>>;

export default async function AdminRetoursPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireUser(["ADMIN"]);
  const retours = await prisma.retour.findMany({
    orderBy: { date: "desc" },
    include: {
      user: { select: { nom: true, prenom: true, email: true } },
      commande: { select: { id: true, total: true } },
    },
  });

  return (
    <>
      <h1>Demandes de retour</h1>
      <AdminNav />
      <Flash error={sp.error} ok={sp.ok} />

      {retours.length === 0 ? (
        <p className="card empty">Aucune demande de retour.</p>
      ) : (
        <div className="stack wide">
          {retours.map((r) => (
            <article key={r.id} className="card" style={{ display: "grid", gap: ".6rem" }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong>Retour — Commande #{r.commandeId}</strong>
                  <div className="muted small">
                    {r.user.prenom} {r.user.nom} ({r.user.email}) · {fmtDate(r.date)} · {dt(r.commande.total)}
                  </div>
                </div>
                <span className={`badge ${r.statut === "ACCEPTE" || r.statut === "TERMINE" ? "ok" : r.statut === "REFUSE" ? "bad" : "warn"}`}>
                  {labelOf(STATUTS_RETOUR, r.statut)}
                </span>
              </div>
              <p style={{ margin: 0 }}><strong>Motif :</strong> {r.motif}</p>
              {r.details && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{r.details}</p>}
              <form action={repondreRetour} className="stack" style={{ gap: ".5rem" }}>
                <input type="hidden" name="id" value={r.id} />
                <div className="row">
                  <label style={{ maxWidth: 220 }}>
                    Statut
                    <select name="statut" defaultValue={r.statut}>
                      {STATUTS_RETOUR.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ flex: 1 }}>
                    Réponse
                    <input name="reponse" defaultValue={r.reponse ?? ""} placeholder="Réponse au client..." />
                  </label>
                  <button className="btn small shrink" type="submit">Enregistrer</button>
                </div>
              </form>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
