import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES } from "@/lib/constants";
import { dt } from "@/lib/format";
import { promoAffichee } from "@/lib/pricing";
import BoutonFavori from "../components/BoutonFavori";
import StockBadge from "../components/StockBadge";

export default async function FavorisPage() {
  const user = await requireUser(CLIENT_ROLES);
  const favoris = await prisma.favori.findMany({
    where: { userId: user.id, produit: { actif: true } },
    include: { produit: { include: { categorie: true, venteFlash: true } } },
    orderBy: { createdAt: "desc" },
  });
  const isPro = user.role === "PROFESSIONNEL";

  return (
    <>
      <div className="section-head">
        <div>
          <h1 style={{ marginBottom: ".2rem" }}>Mes favoris</h1>
          <p className="muted" style={{ margin: 0 }}>
            {favoris.length} produit{favoris.length > 1 ? "s" : ""} enregistré{favoris.length > 1 ? "s" : ""}
          </p>
        </div>
        <Link href="/produits" className="btn secondary small">Voir le catalogue</Link>
      </div>

      {favoris.length === 0 ? (
        <p className="card">
          Vous n’avez pas encore de favoris. Cliquez sur le cœur d’un produit pour l’ajouter ici.
        </p>
      ) : (
        <div className="grid products">
          {favoris.map((f) => {
            const p = f.produit;
            const promo = promoAffichee(p.venteFlash, p.prixDetail);
            return (
              <div key={f.id} className="card product-card favori-card">
                <BoutonFavori produitId={p.id} favori retour="/favoris" petit />
                <Link href={`/produits/${p.id}`} className="favori-card-link">
                  {p.image ? (
                    <div className="product-photo" aria-hidden="true">
                      <img src={p.image} alt={p.nom} loading="lazy" />
                    </div>
                  ) : (
                    <div className="product-mark" aria-hidden="true"><span>{p.nom.charAt(0)}</span></div>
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
                  <div className="product-meta">
                    <StockBadge quantiteStock={p.quantiteStock} seuilAlerte={p.seuilAlerte} prixDetail={p.prixDetail} />
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
