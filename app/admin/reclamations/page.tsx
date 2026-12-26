import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { STATUTS_RECLAMATION, labelOf } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import AdminNav from "../../components/AdminNav";
import Flash from "../../components/Flash";
import { repondreReclamation } from "../../actions/admin";

type SP = Promise<Record<string, string | undefined>>;

export default async function AdminReclamationsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireUser(["ADMIN"]);
  const reclamations = await prisma.reclamation.findMany({
    orderBy: { date: "desc" },
    include: { user: { select: { nom: true, prenom: true, email: true } }, commande: { select: { id: true } } },
  });

  return (
    <>
      <h1>Réclamations clients</h1>
      <AdminNav />
      <Flash error={sp.error} ok={sp.ok} />

      {reclamations.length === 0 ? (
        <p className="card empty">Aucune réclamation.</p>
      ) : (
        <div className="stack wide">
          {reclamations.map((r) => (
            <article key={r.id} className="card" style={{ display: "grid", gap: ".6rem" }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong>{r.sujet}</strong>
                  <div className="muted small">
                    {r.user.prenom} {r.user.nom} ({r.user.email}) · {fmtDate(r.date)}
                    {r.commande ? <> · <Link href={`/admin/commandes`}>Commande #{r.commande.id}</Link></> : null}
                  </div>
                </div>
                <span className={`badge ${r.statut === "RESOLUE" ? "ok" : r.statut === "FERMEE" ? "" : r.statut === "EN_COURS" ? "warn" : "bad"}`}>
                  {labelOf(STATUTS_RECLAMATION, r.statut)}
                </span>
              </div>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{r.message}</p>
              <form action={repondreReclamation} className="stack" style={{ gap: ".5rem" }}>
                <input type="hidden" name="id" value={r.id} />
                <div className="row">
                  <label style={{ maxWidth: 220 }}>
                    Statut
                    <select name="statut" defaultValue={r.statut}>
                      {STATUTS_RECLAMATION.map((s) => (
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
