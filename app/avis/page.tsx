import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import Flash from "../components/Flash";
import { enregistrerAvis, supprimerMonAvis } from "../actions/service";

type SP = Promise<Record<string, string | undefined>>;

function Stars({ note }: { note: number }) {
  return <span className="stars" aria-label={`${note} sur 5`}>{"★".repeat(note)}{"☆".repeat(5 - note)}</span>;
}

function NotesSelect({ name, label, valeur }: { name: string; label: string; valeur?: number | null }) {
  const v = valeur ?? 5;
  return (
    <label>
      {label}
      <select name={name} defaultValue={v}>
        <option value="5">5 - Excellent</option>
        <option value="4">4 - Bien</option>
        <option value="3">3 - Moyen</option>
        <option value="2">2 - Decevant</option>
        <option value="1">1 - Mauvais</option>
      </select>
    </label>
  );
}

export default async function MesAvisPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const user = await requireUser(CLIENT_ROLES);
  const commandes = await prisma.commande.findMany({
    where: {
      userId: user.id,
      OR: [{ statut: "TERMINEE" }, { livraison: { statut: "LIVREE" } }],
    },
    include: {
      avis: true,
      livraison: { include: { livreur: { select: { prenom: true, nom: true } } } },
    },
    orderBy: { dateCommande: "desc" },
  });
  const mesAvis = commandes.filter((c) => c.avis);

  return (
    <>
      <div className="section-head">
        <div>
          <h1 style={{ marginBottom: ".2rem" }}>Mes avis</h1>
          <p className="muted" style={{ margin: 0 }}>
            Donnez votre avis sur la commande, le livreur et le service après réception de votre commande.
          </p>
        </div>
        <div className="row" style={{ gap: ".5rem" }}>
          <Link className="btn secondary small" href="/commandes">Mes commandes</Link>
          <Link className="btn secondary small" href="/reclamations">Mes réclamations</Link>
          <Link className="btn secondary small" href="/retours">Mes retours</Link>
        </div>
      </div>
      <Flash error={sp.error} ok={sp.ok} />

      {commandes.length === 0 ? (
        <p className="card empty">
          Vous n’avez pas encore reçu de commande. Vos avis seront disponibles dès qu’une commande vous
          aura été livrée ou retirée.
        </p>
      ) : (
        <div className="stack wide">
          {mesAvis.length > 0 && (
            <section className="stack">
              <h2>Avis publiés</h2>
              {mesAvis.map((c) => {
                const a = c.avis!;
                return (
                  <article key={a.id} className="card stack" style={{ gap: ".5rem" }}>
                    <div className="row space" style={{ alignItems: "center" }}>
                      <strong>Commande #{c.id}</strong>
                      <span className="muted small">{fmtDate(a.date)}</span>
                    </div>
                    <div className="row" style={{ gap: "1rem", flexWrap: "wrap" }}>
                      <span>Commande : <Stars note={a.noteCommande} /></span>
                      {a.noteLivreur !== null && <span>Livreur : <Stars note={a.noteLivreur} /></span>}
                      <span>Service : <Stars note={a.noteService} /></span>
                    </div>
                    <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{a.commentaire}</p>
                    <div className="row" style={{ gap: ".5rem" }}>
                      <Link className="btn secondary small" href={`#commande-${c.id}`}>Modifier</Link>
                      <form action={supprimerMonAvis}>
                        <input type="hidden" name="avisId" value={a.id} />
                        <button className="btn danger small" type="submit">Supprimer</button>
                      </form>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          <section className="stack">
            <h2>{mesAvis.length > 0 ? "Évaluer une autre commande" : "Commandes reçues à évaluer"}</h2>
            {commandes.filter((c) => !c.avis).length === 0 ? (
              <p className="card" style={{ margin: 0 }}>
                Vous avez déjà donné votre avis pour toutes vos commandes reçues. Utilisez « Modifier »
                ci-dessus pour le changer.
              </p>
            ) : (
              commandes.filter((c) => !c.avis).map((c) => (
                <article key={c.id} id={`commande-${c.id}`} className="card stack" style={{ gap: ".6rem" }}>
                  <div className="row space" style={{ alignItems: "center", flexWrap: "wrap", gap: ".5rem" }}>
                    <div>
                      <strong>Commande #{c.id}</strong>
                      <span className="muted small"> · {fmtDate(c.dateCommande)} · {dt(c.total)}</span>
                    </div>
                    <span className="badge ok">Reçue</span>
                  </div>
                  <p className="muted small" style={{ margin: 0 }}>
                    {c.modeRecuperation === "LIVRAISON"
                      ? `Livraison${c.livraison?.livreur ? ` par ${c.livraison.livreur.prenom} ${c.livraison.livreur.nom}` : ""}`
                      : "Retrait en magasin"}
                  </p>
                  <form action={enregistrerAvis} className="stack">
                    <input type="hidden" name="commandeId" value={c.id} />
                    <div className="row" style={{ gap: ".75rem", flexWrap: "wrap" }}>
                      <NotesSelect name="noteCommande" label="Avis sur la commande" />
                      {c.modeRecuperation === "LIVRAISON" && (
                        <NotesSelect name="noteLivreur" label="Avis sur le livreur" />
                      )}
                      <NotesSelect name="noteService" label="Avis sur le service" />
                    </div>
                    <label>
                      Commentaire
                      <textarea
                        name="commentaire"
                        required
                        minLength={3}
                        maxLength={1000}
                        rows={3}
                        placeholder="Partagez votre expérience avec la commande, la livraison et le service…"
                      />
                    </label>
                    <div>
                      <button className="btn small" type="submit">Publier mon avis</button>
                    </div>
                  </form>
                </article>
              ))
            )}
          </section>
        </div>
      )}
    </>
  );
}
