import type { Livraison, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ENTREPRISE_GPS, STATUTS_LIVRAISON, labelOf } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import { ordonnerTournee } from "@/lib/geo";
import { estLivraisonNabeul } from "@/lib/livraison";
import { contenuQrLigne } from "@/lib/qr";
import Flash from "../components/Flash";
import ScannerQr from "../components/ScannerQr";
import { majStatutLivraison, prendreEnCharge } from "../actions/livreur";

type SP = Promise<Record<string, string | undefined>>;

type LivraisonComplete = Prisma.LivraisonGetPayload<{
  include: {
    commande: { include: { user: true; lignes: { include: { produit: true } } } };
    historique: true;
  };
}>;

// Statuts qu'un livreur peut appliquer (« En attente » est le statut initial)
const CHOIX = STATUTS_LIVRAISON.filter((s) => s.value !== "EN_ATTENTE");

/** Carte OpenStreetMap centrée sur la position GPS exacte de la livraison. */
function CartePosition({ livraison }: { livraison: Livraison }) {
  const { latitude, longitude, adresseLivraison, ville, gouvernorat, commandeId } = livraison;

  if (latitude === null || longitude === null) {
    const requete = encodeURIComponent(
      [adresseLivraison, ville, gouvernorat, "Tunisie"].filter(Boolean).join(", "),
    );
    return (
      <p className="small muted">
        Position GPS non fournie.{" "}
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${requete}`}
          target="_blank"
          rel="noreferrer"
        >
          Voir l’adresse sur Google Maps ↗
        </a>
      </p>
    );
  }

  const delta = 0.004;
  const bbox = encodeURIComponent(
    `${longitude - delta},${latitude - delta},${longitude + delta},${latitude + delta}`,
  );
  const point = encodeURIComponent(`${latitude},${longitude}`);
  const source = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${point}`;

  return (
    <div className="delivery-map-wrap">
      <iframe
        className="delivery-map"
        src={source}
        title={`Localisation de la commande #${commandeId}`}
      />
      <div className="map-tools">
        <span className="muted small">
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </span>
        <a
          className="small"
          href={`https://www.google.com/maps/dir/?api=1&destination=${point}`}
          target="_blank"
          rel="noreferrer"
        >
          Ouvrir l’itinéraire ↗
        </a>
      </div>
    </div>
  );
}

export default async function LivreurPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const livreur = await requireUser(["LIVREUR"]);
  const [livraisons, disponibles] = await Promise.all([
    prisma.livraison.findMany({
      where: { livreurId: livreur.id },
      orderBy: { dateAffectation: "desc" },
      include: {
        commande: { include: { user: true, lignes: { include: { produit: true } } } },
        historique: { orderBy: { dateChangement: "asc" } },
      },
    }),
    // Livraisons créées mais pas encore affectées à un livreur : elles
    // apparaissent immédiatement ici pour être prises en charge.
    prisma.livraison.findMany({
      where: {
        livreurId: null,
        statut: { notIn: ["LIVREE", "ECHEC"] },
        commande: { statut: { not: "ANNULEE" } },
      },
      orderBy: { commande: { dateCommande: "desc" } },
      include: {
        commande: { include: { user: true, lignes: { include: { produit: true } } } },
        historique: { orderBy: { dateChangement: "asc" } },
      },
    }),
  ]);

  const terminee = (s: string) => s === "LIVREE" || s === "ECHEC";
  const aFaire = livraisons.filter((l) => !terminee(l.statut));
  const finies = livraisons.filter((l) => terminee(l.statut));
  const aNabeul = aFaire.filter((l) => estLivraisonNabeul(l));
  const horsNabeul = aFaire.filter((l) => !estLivraisonNabeul(l));

  const tournee = ordonnerTournee(
    aFaire.map((l) => ({ ...l, zoneNabeul: estLivraisonNabeul(l) })),
    ENTREPRISE_GPS,
  );

  const badgeStatut = (statut: string) =>
    statut === "ECHEC" ? "bad" : statut === "EN_COURS" ? "warn" : statut === "LIVREE" ? "ok" : "";

  const carte = (l: LivraisonComplete, avecCarte: boolean) => (
    <div key={l.id} className="card delivery-card">
      <h3>
        Commande #{l.commandeId}{" "}
        <span className={`badge ${badgeStatut(l.statut)}`}>{labelOf(STATUTS_LIVRAISON, l.statut)}</span>
      </h3>

      <p className="small" style={{ margin: 0 }}>
        <span className="badge">{l.gouvernorat ?? "Gouvernorat non précisé"}</span>
        {l.ville && l.ville !== l.gouvernorat && <> · {l.ville}</>}
      </p>

      {avecCarte && <CartePosition livraison={l} />}

      <p style={{ margin: 0 }}>
        <strong>Adresse :</strong> {l.adresseLivraison}
      </p>
      <p style={{ margin: 0 }}>
        <strong>Client :</strong> {l.commande.user.prenom} {l.commande.user.nom}
        {l.commande.user.telephone && (
          <>
            {" · "}
            <a href={`tel:${l.commande.user.telephone.replace(/\s/g, "")}`}>
              {l.commande.user.telephone}
            </a>
          </>
        )}
      </p>
      <ul className="small">
        {l.commande.lignes.map((x) => (
          <li key={x.id}>
            {x.quantite} × {x.produit.nom}
          </li>
        ))}
      </ul>
      <p className="muted small">
        Total commande : {dt(l.commande.total)}
        {l.dateAffectation && ` · affectée le ${fmtDate(l.dateAffectation)}`}
      </p>
      {!terminee(l.statut) && (
        <ScannerQr
          livraisonId={l.id}
          attendus={l.commande.lignes.map((x) => ({
            code: contenuQrLigne({ commandeId: l.commandeId, ligneId: x.id, codeStq: x.produit.codeStq }),
            label: `${x.quantite} × ${x.produit.nom}`,
          }))}
          scannes={(() => {
            try {
              const parsed = l.codesScannes ? JSON.parse(l.codesScannes) : [];
              return Array.isArray(parsed) ? parsed : [];
            } catch {
              return [];
            }
          })()}
        />
      )}
      {!terminee(l.statut) && (
        <>
          <form action={majStatutLivraison} className="row">
            <input type="hidden" name="livraisonId" value={l.id} />
            <select name="statut" defaultValue={l.statut === "EN_ATTENTE" ? "EN_PREPARATION" : l.statut}>
              {CHOIX.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <button className="btn secondary shrink" type="submit">
              Mettre à jour
            </button>
          </form>
          <form action={majStatutLivraison}>
            <input type="hidden" name="livraisonId" value={l.id} />
            <input type="hidden" name="statut" value="LIVREE" />
            <button className="btn shrink" type="submit">
              ✓ Confirmer la livraison
            </button>
          </form>
        </>
      )}
      <ul className="timeline">
        {l.historique.map((h) => (
          <li key={h.id} className="small">
            {labelOf(STATUTS_LIVRAISON, h.statut)} — {fmtDate(h.dateChangement)}
          </li>
        ))}
      </ul>
    </div>
  );

  const carteDisponible = (l: LivraisonComplete) => (
    <div key={l.id} className="card delivery-card">
      <h3>
        Commande #{l.commandeId} <span className="badge warn">Nouvelle</span>
      </h3>
      <p className="small" style={{ margin: 0 }}>
        <span className="badge">{l.gouvernorat ?? "Gouvernorat non précisé"}</span>
        {l.ville && l.ville !== l.gouvernorat && <> · {l.ville}</>}
      </p>
      {estLivraisonNabeul(l) && <CartePosition livraison={l} />}
      <p style={{ margin: 0 }}>
        <strong>Adresse :</strong> {l.adresseLivraison}
      </p>
      <p style={{ margin: 0 }}>
        <strong>Client :</strong> {l.commande.user.prenom} {l.commande.user.nom}
        {l.commande.user.telephone && (
          <>
            {" · "}
            <a href={`tel:${l.commande.user.telephone.replace(/\s/g, "")}`}>
              {l.commande.user.telephone}
            </a>
          </>
        )}
      </p>
      <ul className="small">
        {l.commande.lignes.map((x) => (
          <li key={x.id}>
            {x.quantite} × {x.produit.nom}
          </li>
        ))}
      </ul>
      <p className="muted small">
        Total commande : {dt(l.commande.total)} · passée le {fmtDate(l.commande.dateCommande)}
      </p>
      <ScannerQr
        livraisonId={l.id}
        attendus={l.commande.lignes.map((x) => ({
          code: contenuQrLigne({ commandeId: l.commandeId, ligneId: x.id, codeStq: x.produit.codeStq }),
          label: `${x.quantite} × ${x.produit.nom}`,
        }))}
        scannes={[]}
      />
      <div className="row">
        <form action={prendreEnCharge}>
          <input type="hidden" name="livraisonId" value={l.id} />
          <button className="btn secondary shrink" type="submit">
            Prendre en charge
          </button>
        </form>
        <form action={majStatutLivraison}>
          <input type="hidden" name="livraisonId" value={l.id} />
          <input type="hidden" name="statut" value="LIVREE" />
          <button className="btn shrink" type="submit">
            ✓ Confirmer la livraison
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <h1>Mes livraisons</h1>
      <Flash error={sp.error} ok={sp.ok} />

      <div className="livreur-cols">
      <div className="livreur-col">
      <section className="card tournee">
        <div className="row space" style={{ alignItems: "center" }}>
          <div>
            <h2 style={{ margin: 0 }}>Tournée du jour ({tournee.length})</h2>
            <p className="muted small" style={{ margin: ".25rem 0 0" }}>
              Zone Nabeul d’abord, puis trajet optimisé par proximité GPS depuis la quincaillerie.
            </p>
          </div>
          {tournee.length > 0 && (
            <a
              className="btn secondary small shrink"
              href={`https://www.google.com/maps/dir/?api=1&origin=${ENTREPRISE_GPS.latitude},${ENTREPRISE_GPS.longitude}&destination=${
                tournee[tournee.length - 1].item.latitude !== null && tournee[tournee.length - 1].item.longitude !== null
                  ? `${tournee[tournee.length - 1].item.latitude},${tournee[tournee.length - 1].item.longitude}`
                  : encodeURIComponent(tournee[tournee.length - 1].item.adresseLivraison)
              }`}
              target="_blank"
              rel="noreferrer"
            >
              Ouvrir l’itinéraire complet ↗
            </a>
          )}
        </div>
        {tournee.length === 0 ? (
          <p className="muted small" style={{ margin: "1rem 0 0" }}>Aucune livraison en cours dans votre tournée.</p>
        ) : (
          <ol className="tournee-list">
            {tournee.map(({ item: l, distanceKm: d }, index) => {
              const point =
                l.latitude !== null && l.longitude !== null ? `${l.latitude},${l.longitude}` : null;
              return (
                <li key={l.id} className="tournee-stop">
                  <span className="tournee-num">{index + 1}</span>
                  <div style={{ flex: 1 }}>
                    <strong>
                      {l.commande.user.prenom} {l.commande.user.nom}
                    </strong>{" "}
                    <span className="muted small">· Commande #{l.commandeId}</span>
                    <div className="small">
                      {l.ville || l.gouvernorat || "Zone non précisée"} — {l.adresseLivraison}
                    </div>
                    <div className="muted small">
                      {point ? `GPS ${point}` : "Position GPS non fournie"}
                      {d !== null && ` · ${d.toFixed(1)} km depuis le point précédent`}
                    </div>
                  </div>
                  <a
                    className="btn secondary small shrink"
                    href={
                      point
                        ? `https://www.google.com/maps/dir/?api=1&destination=${point}`
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            [l.adresseLivraison, l.ville, l.gouvernorat, "Tunisie"].filter(Boolean).join(", "),
                          )}`
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Itinéraire ↗
                  </a>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section>
      <h2>Nouvelles livraisons à prendre ({disponibles.length})</h2>
      <p className="muted small">
        Commandes à livrer non encore affectées. Prenez-en une en charge pour la voir dans vos
        livraisons à effectuer.
      </p>
      {disponibles.length === 0 ? (
        <p className="card muted">Aucune nouvelle livraison à prendre pour le moment.</p>
      ) : (
        <div className="grid deliveries">{disponibles.map(carteDisponible)}</div>
      )}
      </section>

      <section>
      <h2>Hors Nabeul ({horsNabeul.length})</h2>
      <p className="muted small">Livraisons dans les autres gouvernorats.</p>
      {horsNabeul.length === 0 ? (
        <p className="card muted">Aucune livraison à effectuer hors de Nabeul.</p>
      ) : (
        <div className="grid deliveries">{horsNabeul.map((l) => carte(l, false))}</div>
      )}
      </section>
      </div>

      <div className="livreur-col">
      <section>
      <h2>À Nabeul ({aNabeul.length})</h2>
      <p className="muted small">
        Livraisons dans le gouvernorat de Nabeul · la position réelle du client est affichée sur la carte.
      </p>
      {aNabeul.length === 0 ? (
        <p className="card muted">Aucune livraison à effectuer à Nabeul.</p>
      ) : (
        <div className="grid deliveries">{aNabeul.map((l) => carte(l, true))}</div>
      )}
      </section>

      {finies.length > 0 && (
        <section>
          <h2>Terminées ({finies.length})</h2>
          <div className="grid deliveries">{finies.map((l) => carte(l, false))}</div>
        </section>
      )}
      </div>
      </div>
    </>
  );
}
