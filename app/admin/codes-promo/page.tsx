import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { dt, fmtDate } from "@/lib/format";
import { verifierCodePromo } from "@/lib/promo";
import AdminNav from "../../components/AdminNav";
import Flash from "../../components/Flash";
import ConfirmButton from "../../components/ConfirmButton";
import { basculerCodePromo, enregistrerCodePromo, supprimerCodePromo } from "../../actions/admin";

type SP = Promise<Record<string, string | undefined>>;

export default async function AdminCodesPromoPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireUser(["ADMIN"]);
  const promos = await prisma.codePromo.findMany({ orderBy: { createdAt: "desc" } });
  const maintenant = new Date();

  return (
    <>
      <h1>Codes promo</h1>
      <AdminNav />
      <Flash error={sp.error} ok={sp.ok} />
      <p className="muted">
        Les codes sont vérifiés côté serveur à l’application dans le panier et à la validation de la commande :
        dates de validité, limite d’utilisation et cumul avec les ventes flash.
      </p>

      <div className="two" style={{ alignItems: "start" }}>
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Nouveau code promo</h3>
          <form action={enregistrerCodePromo} className="stack wide" style={{ maxWidth: "none" }}>
            <div className="row">
              <label>
                Code
                <input name="code" required placeholder="BIENVENUE10" style={{ textTransform: "uppercase" }} />
              </label>
              <label>
                Type
                <select name="type" defaultValue="POURCENTAGE">
                  <option value="POURCENTAGE">Pourcentage (%)</option>
                  <option value="MONTANT">Montant fixe (DT)</option>
                </select>
              </label>
              <label>
                Valeur
                <input name="valeur" type="number" step="0.01" min="0.01" required placeholder="10" />
              </label>
            </div>
            <div className="row">
              <label>
                Date de début (optionnelle)
                <input name="dateDebut" type="date" />
              </label>
              <label>
                Date d’expiration (optionnelle)
                <input name="dateFin" type="date" />
              </label>
              <label>
                Limite d’utilisations (optionnelle)
                <input name="utilisationMax" type="number" min="1" step="1" placeholder="Illimitée" />
              </label>
            </div>
            <label className="check-label">
              <input type="checkbox" name="actif" defaultChecked />
              Actif immédiatement
            </label>
            <button className="btn" type="submit">Créer le code</button>
          </form>
        </div>

        <div className="card stack">
          <h3 style={{ margin: 0 }}>Codes créés ({promos.length})</h3>
          {promos.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Aucun code promo pour le moment.</p>
          ) : (
            <div className="stack" style={{ gap: ".7rem" }}>
              {promos.map((p) => {
                const erreur = verifierCodePromo(p, maintenant);
                return (
                  <div key={p.id} className="notif-item">
                    <div>
                      <span className="badge gros">{p.code}</span>{" "}
                      <strong>{p.type === "POURCENTAGE" ? `-${p.valeur}%` : `-${dt(p.valeur)}`}</strong>{" "}
                      {erreur ? (
                        <span className="badge bad">{erreur}</span>
                      ) : (
                        <span className="badge ok">Valide</span>
                      )}
                      <div className="muted small">
                        Du {fmtDate(p.dateDebut)} {p.dateFin ? `au ${fmtDate(p.dateFin)}` : "(sans expiration)"} ·{" "}
                        {p.utilisations}
                        {p.utilisationMax !== null ? ` / ${p.utilisationMax}` : ""} utilisation(s)
                      </div>
                    </div>
                    <div className="row" style={{ gap: ".4rem", flexShrink: 0 }}>
                      <form action={basculerCodePromo}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className="btn secondary small shrink" type="submit">
                          {p.actif ? "Désactiver" : "Réactiver"}
                        </button>
                      </form>
                      <form action={supprimerCodePromo}>
                        <input type="hidden" name="id" value={p.id} />
                        <ConfirmButton className="btn danger small" confirm={`Supprimer le code ${p.code} ?`}>
                          Supprimer
                        </ConfirmButton>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
