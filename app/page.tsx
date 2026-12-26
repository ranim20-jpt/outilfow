import Link from "next/link";
import { prisma } from "@/lib/db";
import { dt, fmtDate } from "@/lib/format";
import { promoAffichee } from "@/lib/pricing";
import Countdown from "./components/Countdown";

export default async function Accueil() {
  const maintenant = new Date();
  const [cats, produits, ventesFlash] = await Promise.all([
    prisma.categorie.findMany({
      orderBy: { nom: "asc" },
      include: { _count: { select: { produits: { where: { actif: true } } } } },
    }),
    prisma.produit.findMany({
      where: { actif: true, prixDetail: { not: null } },
      orderBy: { id: "asc" },
      take: 8,
      include: { categorie: true, venteFlash: true },
    }),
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
  ]);

  return (
    <>
      <section className="hero">
        <span className="hero-eyebrow">Quincaillerie Bochtiba</span>
        <h1>Tout pour vos travaux, au détail et en gros</h1>
        <p>
          Commandez en ligne, choisissez le retrait en magasin ou la livraison, et suivez
          vos commandes en temps réel. Parcourez le catalogue par catégorie et trouvez
          rapidement l’article qu’il vous faut.
        </p>
        <div className="hero-actions">
          <Link href="/produits" className="btn">
            Voir le catalogue
          </Link>
          <Link href="/inscription" className="btn secondary">
            Créer un compte
          </Link>
        </div>
        <div className="hero-highlights">
          <div className="hero-highlight"><strong>{cats.length}</strong><span>catégories</span></div>
          <div className="hero-highlight"><strong>Détail & gros</strong><span>tarifs adaptés</span></div>
          <div className="hero-highlight"><strong>Livraison</strong><span>ou retrait magasin</span></div>
        </div>
      </section>

      {ventesFlash.length > 0 && (
        <>
          <div className="section-head">
            <h2>⚡ Ventes flash</h2>
            <p>Prix réduits pour une durée limitée</p>
          </div>
          <div className="grid flash-sales">
            {ventesFlash.map((v) => {
              const promo = promoAffichee(v, v.produit.prixDetail);
              if (!promo) return null;
              return (
                <Link key={v.id} href={`/produits/${v.produit.id}`} className="card link flash-card">
                  {v.produit.image ? (
                    <div className="product-photo" aria-hidden="true">
                      <img src={v.produit.image} alt={v.produit.nom} loading="lazy" />
                    </div>
                  ) : null}
                  <div className="flash-card-top">
                    <span className="badge flash">-{promo.remise}%</span>
                    <span className="countdown">
                      <Countdown fin={promo.dateFin.toISOString()} />
                    </span>
                  </div>
                  <strong>{v.produit.nom}</strong>
                  <span className="chip">{v.produit.categorie.nom}</span>
                  <div className="price-row">
                    <span className="price promo">{dt(promo.prixPromo)}</span>
                    <span className="price-old">{dt(v.produit.prixDetail)}</span>
                  </div>
                  <span className="flash-line small">Jusqu’au {fmtDate(v.dateFin)}</span>
                </Link>
              );
            })}
          </div>
        </>
      )}

      <div className="section-head">
        <h2>Nos catégories</h2>
        <p>{cats.length} familles de produits</p>
      </div>
      <div className="grid cats">
        {cats.map((c) => (
          <Link key={c.id} href={`/produits?categorie=${c.id}`} className="card link cat-card">
            <div className="cat-mark" aria-hidden="true">
              <span>{c.nom.charAt(0)}</span>
            </div>
            <div className="cat-body">
              <strong>{c.nom}</strong>
              <span className="muted small">{c._count.produits} articles</span>
            </div>
          </Link>
        ))}
      </div>

      {produits.length > 0 && (
        <>
          <div className="section-head">
            <h2>À découvrir</h2>
            <Link href="/produits" className="muted">
              Tout le catalogue →
            </Link>
          </div>
          <div className="grid products">
            {produits.map((p) => {
              const promo = promoAffichee(p.venteFlash, p.prixDetail);
              return (
                <Link key={p.id} href={`/produits/${p.id}`} className={`card link product-card${promo ? " flash-product" : ""}`}>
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
                  {promo ? (
                    <div className="price-row">
                      <span className="price promo">{dt(promo.prixPromo)}</span>
                      <span className="price-old">{dt(p.prixDetail)}</span>
                      <span className="badge flash">-{promo.remise}%</span>
                    </div>
                  ) : (
                    <span className="price">{dt(p.prixDetail)}</span>
                  )}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
