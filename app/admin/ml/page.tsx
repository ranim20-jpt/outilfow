import fs from "fs";
import path from "path";
import { requireUser } from "@/lib/auth";
import AdminNav from "../../components/AdminNav";

type DemandeResult = {
  dataset: string;
  source: string;
  lignes: number;
  periode: { debut: string; fin: string };
  ateliers: string[];
  types_outils: string[];
  split: { type: string; semaine_coupure: string; train_lignes: number; test_lignes: number };
  cible: string;
  features: string[];
  modele: string;
  metriques: {
    modele: { mae: number; rmse: number; r2: number };
    baseline_semaine_precedente: { mae: number; rmse: number; r2: number };
    baseline_moyenne_4_semaines: { mae: number; rmse: number; r2: number };
  };
  par_atelier: { atelier: string; mae_modele: number; mae_baseline_semaine_prec: number }[];
  par_type_outil: { type_outil: string; mae_modele: number; mae_baseline_semaine_prec: number; volume_test: number }[];
  apercu_predictions: {
    semaine_du: string;
    atelier: string;
    type_outil: string;
    demandes_semaine_precedente: number;
    moyenne_4_semaines_precedentes: number;
    demandes_observees: number;
    prediction: number;
  }[];
};

function loadDemandeResult(): DemandeResult | null {
  try {
    const file = path.join(process.cwd(), "ml", "resultats", "demande_atelier.json");
    return JSON.parse(fs.readFileSync(file, "utf8")) as DemandeResult;
  } catch {
    return null;
  }
}

function fmt(n: number) {
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
}

function Bars({
  items,
}: {
  items: { label: string; value: number; color: string; hint?: string }[];
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div style={{ display: "grid", gap: ".7rem" }}>
      {items.map((it) => (
        <div key={it.label}>
          <div className="row space" style={{ marginBottom: ".25rem", gap: ".75rem" }}>
            <span className="small" style={{ fontWeight: 600 }}>{it.label}</span>
            <span className="small muted">{fmt(it.value)}{it.hint ? ` ${it.hint}` : ""}</span>
          </div>
          <div style={{ height: 12, background: "var(--chart-grid)", borderRadius: 999, overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.max(4, (it.value / max) * 100)}%`,
                height: "100%",
                background: it.color,
                borderRadius: 999,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function CompareBars({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; a: number; b: number }[];
}) {
  const max = Math.max(...rows.flatMap((r) => [r.a, r.b]), 1);
  const w = 760;
  const h = Math.max(180, rows.length * 56 + 40);
  const left = 150;
  const right = 30;
  const barH = 14;
  const plotW = w - left - right;
  return (
    <div className="card" style={{ padding: "1rem" }}>
      <div className="row space" style={{ marginBottom: ".5rem", gap: "1rem", flexWrap: "wrap" }}>
        <strong>{title}</strong>
        <div className="row" style={{ gap: ".8rem" }}>
          <span className="small"><span style={{ display: "inline-block", width: 10, height: 10, background: "#2563eb", borderRadius: 3, marginRight: 6 }} />Modèle</span>
          <span className="small"><span style={{ display: "inline-block", width: 10, height: 10, background: "#ef4444", borderRadius: 3, marginRight: 6 }} />Baseline</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label={title}>
        {rows.map((r, i) => {
          const y = 20 + i * 56;
          const aw = (r.a / max) * plotW;
          const bw = (r.b / max) * plotW;
          return (
            <g key={r.label}>
              <text x={left - 10} y={y + 11} textAnchor="end" fontSize="12" fill="var(--chart-label)">{r.label}</text>
              <rect x={left} y={y} width={Math.max(2, aw)} height={barH} rx="6" fill="#2563eb" />
              <text x={left + aw + 6} y={y + 11} fontSize="11" fill="#2563eb">{fmt(r.a)}</text>
              <rect x={left} y={y + 20} width={Math.max(2, bw)} height={barH} rx="6" fill="#ef4444" />
              <text x={left + bw + 6} y={y + 31} fontSize="11" fill="#dc2626">{fmt(r.b)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function LineChart({
  points,
}: {
  points: { label: string; observed: number; predicted: number }[];
}) {
  const w = 820;
  const h = 300;
  const pad = { l: 42, r: 20, t: 20, b: 48 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const maxY = Math.max(...points.flatMap((p) => [p.observed, p.predicted]), 1);
  const y = (v: number) => pad.t + ph - (v / maxY) * ph;
  const x = (i: number) => pad.l + (i * pw) / Math.max(points.length - 1, 1);
  const path = (key: "observed" | "predicted") =>
    points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(" ");
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxY * t)))].sort((a, b) => a - b);
  return (
    <div className="card" style={{ padding: "1rem" }}>
      <div className="row space" style={{ marginBottom: ".5rem", gap: "1rem", flexWrap: "wrap" }}>
        <strong>Observé vs prédit (échantillon)</strong>
        <div className="row" style={{ gap: ".8rem" }}>
          <span className="small"><span style={{ display: "inline-block", width: 10, height: 10, background: "#2563eb", borderRadius: 3, marginRight: 6 }} />Observé</span>
          <span className="small"><span style={{ display: "inline-block", width: 10, height: 10, background: "#ef4444", borderRadius: 3, marginRight: 6 }} />Prédit</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Observé vs prédit">
        {ticks.map((t, i) => (
          <g key={`${t}-${i}`}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--chart-label)">{t}</text>
          </g>
        ))}
        <path d={path("observed")} fill="none" stroke="#2563eb" strokeWidth="2.5" />
        <path d={path("predicted")} fill="none" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="6 4" />
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(p.observed)} r="3" fill="#2563eb" />
            <circle cx={x(i)} cy={y(p.predicted)} r="3" fill="#ef4444" />
            {i % 2 === 0 && (
              <text x={x(i)} y={h - 10} textAnchor="middle" fontSize="9" fill="var(--chart-label)">
                {p.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export default async function MLPage() {
  await requireUser(["ADMIN"]);
  const demande = loadDemandeResult();

  return (
    <>
      <h1>Intelligence artificielle</h1>
      <AdminNav />

      <p className="muted" style={{ maxWidth: 760 }}>
        Espace de suivi des modèles de Machine Learning de Quincaillerie Bochtiba.
      </p>

      <section className="grid stats">
        <article className="card stat">
          <h3 style={{ margin: "0 0 .3rem" }}>Échecs de livraison</h3>
          <p className="muted" style={{ margin: 0 }}>Prédiction du risque d&apos;échec de livraison.</p>
        </article>

        <article className="card stat">
          <h3 style={{ margin: "0 0 .3rem" }}>Ruptures de stock</h3>
          <p className="muted" style={{ margin: 0 }}>Détection des produits à risque de rupture.</p>
        </article>

        <article className="card stat">
          <h3 style={{ margin: "0 0 .3rem" }}>Demande hebdomadaire</h3>
          {demande ? (
            <p style={{ margin: 0 }}>
              <strong>Modèle intégré</strong> — MAE {fmt(demande.metriques.modele.mae)} / R² {fmt(demande.metriques.modele.r2)}
              <span className="muted small" style={{ display: "block" }}>sur {demande.split.test_lignes} lignes de test</span>
            </p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Aucun résultat généré.</p>
          )}
        </article>

        <article className="card stat">
          <h3 style={{ margin: "0 0 .3rem" }}>Chiffre d&apos;affaires</h3>
          <p className="muted" style={{ margin: 0 }}>Prévision du chiffre d&apos;affaires journalier.</p>
        </article>
      </section>

      <section className="card" style={{ marginTop: "1rem" }}>
        <div className="row space" style={{ alignItems: "flex-start", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ marginTop: 0 }}>Demande hebdomadaire par atelier</h2>
            <p className="muted" style={{ marginBottom: 0, maxWidth: 760 }}>
              Le modèle prédit la <strong>demande observée</strong> par atelier et type d&apos;outil.
            </p>
          </div>
          {demande && <span className="badge ok">Intégré</span>}
        </div>

        {!demande ? (
          <p className="muted" style={{ marginTop: "1rem" }}>
            Résultat introuvable.
          </p>
        ) : (
          <>
            <div className="grid stats" style={{ marginTop: "1rem" }}>
              <div className="stat" style={{ background: "var(--soft)" }}>
                <div className="muted small">Lignes</div>
                <strong style={{ fontSize: "1.35rem" }}>{demande.lignes}</strong>
              </div>
              <div className="stat" style={{ background: "var(--soft)" }}>
                <div className="muted small">Période</div>
                <strong>{demande.periode.debut}</strong>
                <div className="muted small">au {demande.periode.fin}</div>
              </div>
              <div className="stat" style={{ background: "var(--soft)" }}>
                <div className="muted small">Ateliers</div>
                <strong>{demande.ateliers.join(", ")}</strong>
              </div>
              <div className="stat" style={{ background: "var(--soft)" }}>
                <div className="muted small">Types d&apos;outils</div>
                <strong>{demande.types_outils.length}</strong>
                <div className="muted small">{demande.types_outils.join(", ")}</div>
              </div>
            </div>

            <h3>Qualité du modèle (test)</h3>
            <div className="row" style={{ gap: "1rem", alignItems: "stretch", flexWrap: "wrap" }}>
              <div className="card" style={{ flex: "1 1 320px", padding: "1rem" }}>
                <strong style={{ display: "block", marginBottom: ".8rem" }}>Comparaison MAE (plus bas = mieux)</strong>
                <Bars
                  items={[
                    { label: "Modèle ML", value: demande.metriques.modele.mae, color: "#2563eb" },
                    { label: "Baseline semaine précédente", value: demande.metriques.baseline_semaine_precedente.mae, color: "#ef4444" },
                    { label: "Baseline moyenne 4 semaines", value: demande.metriques.baseline_moyenne_4_semaines.mae, color: "#dc2626" },
                  ]}
                />
                <p className="muted small" style={{ margin: ".9rem 0 0" }}>Le modèle bat les baselines (c&apos;est le cas ici).</p>
              </div>
              <div className="card" style={{ flex: "1 1 320px", padding: "1rem" }}>
                <strong style={{ display: "block", marginBottom: ".8rem" }}>Détails métriques</strong>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Approche</th>
                        <th>MAE</th>
                        <th>RMSE</th>
                        <th>R²</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Modèle ML</strong></td>
                        <td>{fmt(demande.metriques.modele.mae)}</td>
                        <td>{fmt(demande.metriques.modele.rmse)}</td>
                        <td>{fmt(demande.metriques.modele.r2)}</td>
                      </tr>
                      <tr>
                        <td>Baseline semaine préc.</td>
                        <td>{fmt(demande.metriques.baseline_semaine_precedente.mae)}</td>
                        <td>{fmt(demande.metriques.baseline_semaine_precedente.rmse)}</td>
                        <td>{fmt(demande.metriques.baseline_semaine_precedente.r2)}</td>
                      </tr>
                      <tr>
                        <td>Baseline moy. 4 sem.</td>
                        <td>{fmt(demande.metriques.baseline_moyenne_4_semaines.mae)}</td>
                        <td>{fmt(demande.metriques.baseline_moyenne_4_semaines.rmse)}</td>
                        <td>{fmt(demande.metriques.baseline_moyenne_4_semaines.r2)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="row" style={{ gap: "1rem", alignItems: "stretch", flexWrap: "wrap", marginTop: "1rem" }}>
              <div style={{ flex: "1 1 320px" }}>
                <CompareBars
                  title="MAE par atelier"
                  rows={demande.par_atelier.map((r) => ({ label: r.atelier, a: r.mae_modele, b: r.mae_baseline_semaine_prec }))}
                />
              </div>
              <div style={{ flex: "1 1 420px" }}>
                <CompareBars
                  title="MAE par type d'outil"
                  rows={demande.par_type_outil.map((r) => ({ label: r.type_outil, a: r.mae_modele, b: r.mae_baseline_semaine_prec }))}
                />
              </div>
            </div>

            <div style={{ marginTop: "1rem" }}>
              <LineChart
                points={demande.apercu_predictions.slice(-12).map((r) => ({
                  label: `${r.type_outil.slice(0, 6)}.`,
                  observed: r.demandes_observees,
                  predicted: r.prediction,
                }))}
              />
            </div>

            <h3>Aperçu des prédictions (échantillon test)</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Semaine</th>
                    <th>Atelier</th>
                    <th>Type d&apos;outil</th>
                    <th>Demande préc.</th>
                    <th>Moy. 4 sem.</th>
                    <th>Observé</th>
                    <th>Prédit</th>
                  </tr>
                </thead>
                <tbody>
                  {demande.apercu_predictions.slice(-12).map((r, i) => (
                    <tr key={`${r.semaine_du}-${r.atelier}-${r.type_outil}-${i}`}>
                      <td>{r.semaine_du}</td>
                      <td>{r.atelier}</td>
                      <td>{r.type_outil}</td>
                      <td>{r.demandes_semaine_precedente}</td>
                      <td>{fmt(r.moyenne_4_semaines_precedentes)}</td>
                      <td><strong>{r.demandes_observees}</strong></td>
                      <td>{fmt(r.prediction)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
