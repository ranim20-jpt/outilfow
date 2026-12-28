import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { CLIENT_ROLES, PAGE_SIZE } from "@/lib/constants";
import { dt } from "@/lib/format";
import { promoAffichee } from "@/lib/pricing";
import BoutonFavori from "../components/BoutonFavori";
import Countdown from "../components/Countdown";
import StockBadge from "../components/StockBadge";

type SP = Promise<Record<string, string | undefined>>;

export default async function CataloguePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const session = await getSession();
  const isClient = !!session && CLIENT_ROLES.includes(session.role as (typeof CLIENT_ROLES)[number]);
  const isPro = session?.role === "PROFESSIONNEL";

  const q = (sp.q ?? "").trim();
  const categorie = Number(sp.categorie) || undefined;
  const min = sp.min ? Number(sp.min) : NaN;
  const max = sp.max ? Number(sp.max) : NaN;
  const tri = sp.tri ?? "nom";
  const enStock = sp.stock === "1";
  const flashSeul = sp.flash === "1";
  const page = Math.max(1, Number(sp.page) || 1);
  const prixInvalide = !Number.isNaN(min) && !Number.isNaN(max) && min > max;
  const maintenant = new Date();

  const prixFilter: Prisma.FloatNullableFilter = {};
  if (!Number.isNaN(min)) prixFilter.gte = min;
  if (!Number.isNaN(max)) prixFilter.lte = max;

  const where: Prisma.ProduitWhereInput = {
    actif: true,
    ...(q ? { OR: [{ nom: { contains: q } }, { codeStq: { contains: q } }] } : {}),
    ...(categorie ? { categorieId: categorie } : {}),
    ...(Object.keys(prixFilter).length ? { prixDetail: prixFilter } : {}),
    ...(enStock ? { quantiteStock: { gt: 0 } } : {}),
    ...(flashSeul
      ? {
          venteFlash: {
            is: {
              active: true,
              dateDebut: { lte: maintenant },
              dateFin: { gte: maintenant },
            },
          },
        }
      : {}),
  };
  const orderBy: Prisma.ProduitOrderByWithRelationInput =
    tri === "prix_asc"
      ? { prixDetail: "asc" }
      : tri === "prix_desc"
        ? { prixDetail: "desc" }
        : tri === "popularite"
          ? { lignesCommande: { _count: "desc" } }
          : { nom: "asc" };

  const total = await prisma.produit.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const [produits, categories, ventesFlash, favoris] = await Promise.all([
    prisma.produit.findMany({
      where,
      orderBy,
      skip: (safePage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { categorie: true, venteFlash: true },
    }),
    prisma.categorie.findMany({ orderBy: { nom: "asc" } }),
    prisma.venteFlash.findMany({
      where: {
        active: true,
        dateDebut: { lte: maintenant },
        dateFin: { gte: maintenant },
        produit: { actif: true, quantiteStock: { gt: 0 } },
      },
      include: { produit: { include: { categorie: true } } },
      orderBy: { dateFin: "asc" },
      take: 4,
    }),
    isClient
      ? prisma.favori.findMany({ where: { userId: session!.id }, select: { produitId: true } })
      : Promise.resolve([]),
  ]);
  const favoriIds = new Set(favoris.map((f) => f.produitId));

  const paramsDeBase = () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (categorie) params.set("categorie", String(categorie));
    if (!Number.isNaN(min)) params.set("min", String(min));
    if (!Number.isNaN(max)) params.set("max", String(max));
    if (tri !== "nom") params.set("tri", tri);
    if (enStock) params.set("stock", "1");
    if (flashSeul) params.set("flash", "1");
    return params;
  };
  const href = (p: number) => {
    const params = paramsDeBase();
    params.set("page", String(p));
    return `/produits?${params.toString()}`;
  };
  const retour = href(safePage);
  const filtreActif = !!(q || categorie || !Number.isNaN(min) || !Number.isNaN(max) || enStock || flashSeul || tri !== "nom");

  return (
    <>
      <div className="section-head">
        <div>
          <h1 style={{ marginBottom: ".2rem" }}>Catalogue</h1>
          <p className="muted" style={{ margin: 0 }}>
            {total} produit{total > 1 ? "s" : ""} trouvé{total > 1 ? "s" : ""}
          </p>
        </div>
        {filtreActif && <Link href="/produits" className="btn secondary small">Réinitialiser les filtres</Link>}
      </div>

      {ventesFlash.length > 0 && !filtreActif && (
        <div className="flash-promo-strip">
          <div className="flash-promo-strip-head">
            <div>
              <strong>⚡ Ventes flash en cours</strong>
              <p className="muted small" style={{ margin: 0 }}>Profitez des prix réduits avant la fin du chrono.</p>
            </div>
            <span className="badge flash">{ventesFlash.length} offre{ventesFlash.length > 1 ? "s" : ""}</span>
          </div>
          <div className="flash-promo-strip-items">
            {ventesFlash.map((v) => {
              const promo = promoAffichee(v, v.produit.prixDetail);
              if (!promo) return null;
              return (
                <Link key={v.id} href={`/produits/${v.produit.id}`} className="flash-promo-pill">
                  <span className="flash-promo-name">{v.produit.nom}</span>
                  <span className="price promo">{dt(promo.prixPromo)}</span>
                  <span className="badge flash">-{promo.remise}%</span>
                  <span className="countdown"><Countdown fin={promo.dateFin.toISOString()} /></span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <form className="filters" method="get">
        <label>
          Recherche (nom ou code)
          <input name="q" defaultValue={q} placeholder="Ex. perceuse, KTH055…" />
        </label>
        <label>
          Catégorie
          <select name="categorie" defaultValue={categorie ? String(categorie) : ""}>
            <option value="">Toutes</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </label>
        <label>
          Prix min (DT)
          <input name="min" type="number" step="0.001" min="0" defaultValue={Number.isNaN(min) ? "" : min} />
        </label>
        <label>
          Prix max (DT)
          <input name="max" type="number" step="0.001" min="0" defaultValue={Number.isNaN(max) ? "" : max} />
        </label>
        <label>
          Tri
          <select name="tri" defaultValue={tri}>
            <option value="nom">Nom (A → Z)</option>
            <option value="prix_asc">Prix croissant</option>
            <option value="prix_desc">Prix décroissant</option>
            <option value="popularite">Popularité</option>
          </select>
        </label>
        <div className="filter-checks">
          <label className="check-label">
            <input type="checkbox" name="stock" value="1" defaultChecked={enStock} />
            En stock
          </label>
          <label className="check-label">
            <input type="checkbox" name="flash" value="1" defaultChecked={flashSeul} />
            Ventes flash
          </label>
        </div>
        <button className="btn shrink" type="submit">
          Filtrer
        </button>
      </form>

      {prixInvalide && <p className="flash error">Le prix minimum ne peut pas dépasser le prix maximum.</p>}

      <div className="grid products">
        {produits.map((p) => {
          const promo = promoAffichee(p.venteFlash, p.prixDetail);
          return (
            <div key={p.id} className={`card link product-card${promo ? " flash-product" : ""} product-card-wrap`}>
              {isClient && (
                <BoutonFavori produitId={p.id} favori={favoriIds.has(p.id)} retour={retour} petit />
              )}
              <Link href={`/produits/${p.id}`} className="product-card-link">
                {p.image ? (
                  <div className="product-photo" aria-hidden="true">
                    <img src={p.image} alt={p.nom} loading="lazy" />
                  </div>
                ) : (
                  <div className="product-mark" aria-hidden="true">
                    <span>{p.nom.charAt(0)}</span>
                  </div>
                )}
                <span className="chip">{p.categorie.nom}</span>
                <strong>{p.nom}</strong>
                <div className="price-row">
                  {promo ? (
                    <>
                      <span className="price promo">{dt(promo.prixPromo)}</span>
                      <span className="price-old">{dt(p.prixDetail)}</span>
                      <span className="badge flash">-{promo.remise}%</span>
                    </>
                  ) : (
                    <span className="price">{dt(p.prixDetail)}</span>
                  )}
                  {isPro && p.prixGros !== null && <span className="badge gros">Pro {dt(p.prixGros)}</span>}
                </div>
                {promo && (
                  <span className="flash-line small">
                    Vente flash · <Countdown fin={promo.dateFin.toISOString()} />
                  </span>
                )}
                {isPro && p.prixGros !== null && (
                  <span className="small muted">
                    Prix pro dès {p.quantiteMinGros} {p.unite}
                  </span>
                )}
                <div className="product-meta">
                  <StockBadge quantiteStock={p.quantiteStock} seuilAlerte={p.seuilAlerte} prixDetail={p.prixDetail} />
                </div>
              </Link>
            </div>
          );
        })}
      </div>

      {produits.length === 0 && <p className="card empty">Aucun produit ne correspond à votre recherche.</p>}

      {pages > 1 && (
        <div className="pager">
          {safePage > 1 && (
            <Link className="btn secondary small" href={href(safePage - 1)}>
              ← Précédent
            </Link>
          )}
          <span className="muted">
            Page {safePage} / {pages}
          </span>
          {safePage < pages && (
            <Link className="btn secondary small" href={href(safePage + 1)}>
              Suivant →
            </Link>
          )}
        </div>
      )}
    </>
  );
}
