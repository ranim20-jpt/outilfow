import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { PAGE_SIZE } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import AdminNav from "../../components/AdminNav";
import Flash from "../../components/Flash";
import ConfirmButton from "../../components/ConfirmButton";
import { ajusterStock, creerCategorie, renommerCategorie, supprimerCategorie } from "../../actions/admin";

type SP = Promise<Record<string, string | undefined>>;

export default async function AdminProduitsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireUser(["ADMIN"]);
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.ProduitWhereInput = q ? { OR: [{ nom: { contains: q } }, { codeStq: { contains: q } }] } : {};

  const total = await prisma.produit.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const [produits, categories, mouvements] = await Promise.all([
    prisma.produit.findMany({
      where,
      orderBy: { nom: "asc" },
      skip: (safePage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { categorie: true },
    }),
    prisma.categorie.findMany({
      orderBy: { nom: "asc" },
      include: { _count: { select: { produits: true } } },
    }),
    prisma.mouvementStock.findMany({
      include: { produit: { select: { nom: true, codeStq: true } }, utilisateur: { select: { prenom: true, nom: true } } },
      orderBy: { date: "desc" },
      take: 40,
    }),
  ]);
  const lien = (p: number) => `/admin/produits?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <>
      <h1>Produits</h1>
      <AdminNav />
      <Flash error={sp.error} ok={sp.ok} />
      <div className="filters">
        <form method="get" className="row" style={{ flex: 2 }}>
          <label>
            Recherche (nom ou code)
            <input name="q" defaultValue={q} />
          </label>
          <button className="btn secondary shrink" type="submit">
            Chercher
          </button>
        </form>
        <Link href="/admin/produits/nouveau" className="btn">
          + Nouveau produit
        </Link>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Produit</th>
              <th>Catégorie</th>
              <th>Détail</th>
              <th>Gros (dès)</th>
              <th>Stock</th>
              <th>Ajustement rapide</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {produits.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="cell-product" style={{ display: "flex", gap: ".75rem", alignItems: "center" }}>
                    {p.image ? (
                      <img src={p.image} alt={p.nom} loading="lazy" style={{ width: 44, height: 44, objectFit: "contain", borderRadius: 8, border: "1px solid var(--line)", background: "#fff", flex: "0 0 auto" }} />
                    ) : null}
                    <div>
                      <span className="title">{p.nom}</span>
                      <div className="muted small">{p.codeStq}</div>
                      {!p.actif && <span className="badge">Archivé</span>}
                    </div>
                  </div>
                </td>
                <td>{p.categorie.nom}</td>
                <td>{dt(p.prixDetail)}</td>
                <td>
                  {p.prixGros === null ? "—" : `${dt(p.prixGros)} (${p.quantiteMinGros})`}
                </td>
                <td>
                  {p.quantiteStock}{" "}
                  {p.quantiteStock <= 0 ? (
                    <span className="badge bad">Rupture</span>
                  ) : p.quantiteStock <= p.seuilAlerte ? (
                    <span className="badge warn">Faible</span>
                  ) : null}
                </td>
                <td>
                  <form action={ajusterStock} className="stock-adjust">
                    <input type="hidden" name="produitId" value={p.id} />
                    <input
                      name="quantite"
                      type="number"
                      min="0"
                      step="1"
                      defaultValue={p.quantiteStock}
                      aria-label={`Stock de ${p.nom}`}
                    />
                    <button className="btn secondary small shrink" type="submit">
                      Appliquer
                    </button>
                  </form>
                </td>
                <td>
                  <Link href={`/admin/produits/${p.id}`}>Modifier</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        {safePage > 1 && (
          <Link className="btn secondary small" href={lien(safePage - 1)}>
            ← Précédent
          </Link>
        )}
        <span className="muted">
          Page {safePage} / {pages} · {total} produit(s)
        </span>
        {safePage < pages && (
          <Link className="btn secondary small" href={lien(safePage + 1)}>
            Suivant →
          </Link>
        )}
      </div>

      <h2>Catégories</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nom</th>
              <th>Produits</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id}>
                <td>
                  <form action={renommerCategorie} className="row">
                    <input type="hidden" name="id" value={c.id} />
                    <input name="nom" defaultValue={c.nom} required aria-label="Nom de la catégorie" />
                    <button className="btn secondary small shrink" type="submit">
                      Renommer
                    </button>
                  </form>
                </td>
                <td>{c._count.produits}</td>
                <td>
                  {c._count.produits > 0 ? (
                    <span className="muted small">Utilisée</span>
                  ) : (
                    <form action={supprimerCategorie}>
                      <input type="hidden" name="id" value={c.id} />
                      <ConfirmButton
                        className="btn danger small"
                        confirm={`Supprimer définitivement la catégorie « ${c.nom} » ?`}
                      >
                        Supprimer
                      </ConfirmButton>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Nouvelle catégorie</h2>
      <form action={creerCategorie} className="row card" style={{ maxWidth: 520 }}>
        <label>
          Nom
          <input name="nom" required />
        </label>
        <button className="btn shrink" type="submit">
          Ajouter
        </button>
      </form>

      <div className="section-head" style={{ marginTop: "1.8rem" }}>
        <div>
          <h2 style={{ margin: 0 }}>Historique des mouvements de stock</h2>
          <p className="muted small" style={{ margin: ".2rem 0 0" }}>
            Entrées, ventes, ajustements et annulations (40 derniers mouvements).
          </p>
        </div>
        <a className="btn secondary small" href="/admin/export?type=mouvements&format=csv">
          Exporter CSV ↓
        </a>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Produit</th>
              <th>Variation</th>
              <th>Stock après</th>
              <th>Motif</th>
              <th>Utilisateur</th>
            </tr>
          </thead>
          <tbody>
            {mouvements.length === 0 ? (
              <tr>
                <td colSpan={7} className="muted">Aucun mouvement enregistré pour le moment.</td>
              </tr>
            ) : (
              mouvements.map((m) => (
                <tr key={m.id}>
                  <td className="small">{fmtDate(m.date)}</td>
                  <td>
                    <span className={`badge ${m.type === "VENTE" || m.type === "AJUSTEMENT" ? "warn" : "ok"}`}>
                      {m.type}
                    </span>
                  </td>
                  <td>
                    <strong>{m.produit.nom}</strong>
                    <div className="muted small">{m.produit.codeStq}</div>
                  </td>
                  <td className={m.quantite > 0 ? "ok" : "bad-amount"}>
                    <strong>{m.quantite > 0 ? `+${m.quantite}` : m.quantite}</strong>
                  </td>
                  <td>{m.stockApres}</td>
                  <td className="small muted">{m.motif ?? "—"}</td>
                  <td className="small muted">
                    {m.utilisateur ? `${m.utilisateur.prenom} ${m.utilisateur.nom}` : "Système"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
