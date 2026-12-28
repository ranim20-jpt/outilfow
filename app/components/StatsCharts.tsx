const BLEU = "#2563eb";
const ROUGE = "#ef4444";

function fmt(n: number) {
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

export function GraphiqueBarres({
  titre,
  items,
  unite = "",
}: {
  titre: string;
  items: { label: string; value: number; couleur?: string }[];
  unite?: string;
}) {
  const w = 760;
  const h = 240;
  const pad = { l: 44, r: 16, t: 22, b: 48 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const max = Math.max(...items.map((i) => i.value), 1);
  const pas = pw / Math.max(items.length, 1);
  const largeur = Math.min(38, pas * 0.62);
  const y = (v: number) => pad.t + ph - (v / max) * ph;
  // Valeurs arrondies dédupliquées : évite les graduations identiques (et les clés React dupliquées)
  // lorsque le maximum est petit (ex. max = 2).
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t)))].sort((a, b) => a - b);

  return (
    <div className="card stat-chart">
      <strong>{titre}</strong>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label={titre}>
        {ticks.map((t, i) => (
          <g key={`${t}-${i}`}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--chart-label)">
              {fmt(t)}
            </text>
          </g>
        ))}
        {items.map((it, i) => {
          const x = pad.l + i * pas + (pas - largeur) / 2;
          const hauteur = Math.max(2, (it.value / max) * ph);
          return (
            <g key={`${it.label}-${i}`}>
              <rect x={x} y={y(it.value)} width={largeur} height={hauteur} rx="5" fill={it.couleur ?? BLEU} />
              {it.value > 0 && (
                <text x={x + largeur / 2} y={y(it.value) - 5} textAnchor="middle" fontSize="10" fill="var(--chart-value)">
                  {fmt(it.value)}
                </text>
              )}
              <text x={x + largeur / 2} y={h - 26} textAnchor="middle" fontSize="10" fill="var(--chart-label)">
                {it.label}
              </text>
            </g>
          );
        })}
        {unite && (
          <text x={pad.l} y={h - 6} fontSize="10" fill="var(--chart-label)">
            {unite}
          </text>
        )}
      </svg>
    </div>
  );
}

export function GraphiqueBarresHoriz({
  titre,
  items,
}: {
  titre: string;
  items: { label: string; value: number; couleur?: string }[];
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="card stat-chart">
      <strong>{titre}</strong>
      <div className="barres-horiz">
        {items.map((it, i) => (
          <div key={`${it.label}-${i}`} className="barre-horiz">
            <div className="row space small" style={{ marginBottom: ".2rem", gap: ".6rem" }}>
              <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {it.label}
              </span>
              <span className="muted">{fmt(it.value)}</span>
            </div>
            <div className="barre-piste">
              <div
                className="barre-remplissage"
                style={{
                  width: `${Math.max(3, (it.value / max) * 100)}%`,
                  background: it.couleur ?? BLEU,
                }}
              />
            </div>
          </div>
        ))}
        {items.length === 0 && <p className="muted small">Aucune donnée.</p>}
      </div>
    </div>
  );
}

export { BLEU, ROUGE };
