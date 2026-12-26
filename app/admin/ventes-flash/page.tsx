import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { dt, fmtDate } from "@/lib/format";
import AdminNav from "../../components/AdminNav";
import ConfirmButton from "../../components/ConfirmButton";
import Flash from "../../components/Flash";
import {
  basculerVenteFlash,
  enregistrerVenteFlash,
  supprimerVenteFlash,
} from "../../actions/admin";

type SP = Promise<Record<string, string | undefined>>;

/** Valeur au format attendu par <input type="datetime-local">. */
function valeurDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`;
}

export default async function AdminVentesFlashPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireUser(["ADMIN"]);
  const maintenant = new Date();

  const [ventes, produits] = await Promise.all([
    prisma.venteFlash.findMany({
      orderBy: [{ active: "desc" }, { dateFin: "asc" }],
      include: { produit: { include: { categorie: true } } },
    }),
    prisma.produit.findMany({
      where: { actif: true, prixDetail: { not: null } },
      orderBy: { nom: "asc" },
      select: {
        id: true,
        nom: true,
        codeStq: true,
        prixDetail: true,
        unite: true,
        quantiteStock: true,
      },
    }),
  ]);

  const selectionId = Number(sp.produit) || produits[0]?.id;
  const selection = produits.find((p) => p.id === selectionId);
  const venteSelection = ventes.find((v) => v.produitId === selectionId);
  const debut = venteSelection?.dateDebut ?? maintenant;
  const fin = venteSelection?.dateFin ?? new Date(maintenant.getTime() + 48 * 3600 * 1000);

  const statut = (v: (typeof ventes)[number]) => {
    if (!v.active) return { label: "Désactivée", classe: "bad" };
    if (v.dateDebut.getTime() > maintenant.getTime()) return { label: "À venir", classe: "warn" };
    if (v.dateFin.getTime() < maintenant.getTime()) return { label: "Terminée", classe: "" };
    return { label: "En cours", classe: "ok" };
  };

  return (
    <>
      <h1>Ventes flash</h1>
      <AdminNav />
      <Flash error={sp.error} ok={sp.ok} />

      <p className="muted">
        Un prix promotionnel limité dans le temps sur un produit. Le prix de la vente flash est appliqué
        automatiquement au panier et aux commandes, et une notification est envoyée aux clients au démarrage.
      </p>

      {produits.length === 0 ? (
        <p className="card">Aucun produit actif avec un prix de détail : créez d’abord un produit.</p>
      ) : (
        <>
          <h2>{venteSelection ? "Modifier la vente flash" : "Nouvelle vente flash"}</h2>
          <form action={enregistrerVenteFlash} className="stack wide card">
            <div className="row">
              <label>
                Produit
                <select name="produitId" defaultValue={selectionId ?? ""} required>
                  {produits.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nom} — {dt(p.prixDetail)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Prix promo (DT, HTVA)
                <input
                  name="prixPromo"
                  type="number"
                  step="0.001"
                  min="0.001"
                  defaultValue={venteSelection?.prixPromo ?? ""}
                  placeholder={selection?.prixDetail ? `moins de ${selection.prixDetail.toFixed(3)}` : ""}
                  required
                />
              </label>
            </div>
            <div className="row">
              <label>
                Début
                <input name="dateDebut" type="datetime-local" defaultValue={valeurDate(debut)} required />
              </label>
              <label>
                Fin
                <input name="dateFin" type="datetime-local" defaultValue={valeurDate(fin)} required />
              </label>
            </div>
            <label style={{ display: "flex", gap: ".5rem", alignItems: "center" }}>
              <input type="checkbox" name="active" defaultChecked={venteSelection?.active ?? true} /> Vente flash
              activée
            </label>
            <p className="muted small" style={{ margin: 0 }}>
              Le prix promo doit être inférieur au prix de détail. La sélection d’un produit déjà en vente flash
              remplace ses réglages.
            </p>
            <button className="btn" type="submit">
              {venteSelection ? "Enregistrer les modifications" : "Créer la vente flash"}
            </button>
          </form>
        </>
      )}

      <h2>Ventes flash existantes</h2>
      {ventes.length === 0 ? (
        <p className="card empty">Aucune vente flash pour le moment.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Produit</th>
                <th>Prix détail</th>
                <th>Prix promo</th>
                <th>Période</th>
                <th>Statut</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {ventes.map((v) => {
                const s = statut(v);
                return (
                  <tr key={v.id}>
                    <td>
                      <div className="cell-product" style={{ display: "flex", gap: ".75rem", alignItems: "center" }}>
                        {v.produit.image ? (
                          <img src={v.produit.image} alt={v.produit.nom} loading="lazy" style={{ width: 44, height: 44, objectFit: "contain", borderRadius: 8, border: "1px solid var(--line)", background: "#fff", flex: "0 0 auto" }} />
                        ) : null}
                        <div>
                          <span className="title">{v.produit.nom}</span>
                          <div className="muted small">
                            {v.produit.codeStq} · {v.produit.categorie.nom}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{dt(v.produit.prixDetail)}</td>
                    <td>
                      <strong>{dt(v.prixPromo)}</strong>{" "}
                      {v.produit.prixDetail !== null && v.produit.prixDetail > 0 && (
                        <span className="badge flash">
                          -{Math.round((1 - v.prixPromo / v.produit.prixDetail) * 100)}%
                        </span>
                      )}
                    </td>
                    <td className="small">
                      Du {fmtDate(v.dateDebut)}
                      <br />
                      au {fmtDate(v.dateFin)}
                    </td>
                    <td>
                      <span className={`badge ${s.classe}`}>{s.label}</span>
                    </td>
                    <td>
                      <div className="row" style={{ gap: ".4rem", flexWrap: "nowrap" }}>
                        <Link className="btn secondary small" href={`/admin/ventes-flash?produit=${v.produitId}`}>
                          Modifier
                        </Link>
                        <form action={basculerVenteFlash}>
                          <input type="hidden" name="id" value={v.id} />
                          <button className="btn secondary small" type="submit">
                            {v.active ? "Désactiver" : "Activer"}
                          </button>
                        </form>
                        <form action={supprimerVenteFlash}>
                          <input type="hidden" name="id" value={v.id} />
                          <ConfirmButton
                            className="btn danger small"
                            confirm={`Supprimer la vente flash de « ${v.produit.nom} » ?`}
                          >
                            Supprimer
                          </ConfirmButton>
                        </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
