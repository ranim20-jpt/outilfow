"""
Prédiction de la demande hebdomadaire (dataset OutilFlow_donnees.xlsx -> demande_hebdo_atelier.csv).

- Cible : demandes_observees
- Variables : atelier, type_outil, jours_ouverture_prevus, chantiers_prevus,
  demandes_semaine_precedente, moyenne_4_semaines_precedentes, mois, semaine_iso
- Coupe chronologique 80/20 (pas de mélange aléatoire).
- Sorties : ml/resultats/demande_atelier.json + ml/resultats/demande_atelier_predictions.csv

Usage:
  python ml/predire_demande_atelier.py
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "demande_hebdo_atelier.csv"
OUT_DIR = ROOT / "resultats"


def main() -> None:
    df = pd.read_csv(DATA, parse_dates=["semaine_du"])
    df = df.sort_values(["semaine_du", "atelier", "type_outil"]).reset_index(drop=True)

    # Features temporelles (pas de fuite : on n'utilise pas la cible)
    df["mois"] = df["semaine_du"].dt.month
    df["semaine_iso"] = df["semaine_du"].dt.isocalendar().week.astype(int)
    df["annee"] = df["semaine_du"].dt.year

    feature_cols_num = [
        "jours_ouverture_prevus",
        "chantiers_prevus",
        "demandes_semaine_precedente",
        "moyenne_4_semaines_precedentes",
        "mois",
        "semaine_iso",
    ]
    feature_cols_cat = ["atelier", "type_outil"]
    target = "demandes_observees"

    # Coupe chronologique 80/20
    weeks = sorted(df["semaine_du"].unique())
    cut = weeks[int(len(weeks) * 0.8)]
    train = df[df["semaine_du"] < cut].copy()
    test = df[df["semaine_du"] >= cut].copy()

    X_train = train[feature_cols_num + feature_cols_cat]
    y_train = train[target]
    X_test = test[feature_cols_num + feature_cols_cat]
    y_test = test[target]

    model = Pipeline(
        steps=[
            ("prep", ColumnTransformer([
                ("cat", OneHotEncoder(handle_unknown="ignore"), feature_cols_cat),
                ("num", "passthrough", feature_cols_num),
            ])),
            ("reg", HistGradientBoostingRegressor(random_state=42, max_depth=4, learning_rate=0.06)),
        ]
    )
    model.fit(X_train, y_train)
    pred = model.predict(X_test)

    # Baselines
    pred_prev = test["demandes_semaine_precedente"].to_numpy(dtype=float)
    pred_avg4 = test["moyenne_4_semaines_precedentes"].to_numpy(dtype=float)

    def metrics(y_true, y_pred):
        mae = float(mean_absolute_error(y_true, y_pred))
        rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
        r2 = float(r2_score(y_true, y_pred))
        return {"mae": round(mae, 3), "rmse": round(rmse, 3), "r2": round(r2, 4)}

    by_tool = []
    for tool, g in test.assign(pred=pred).groupby("type_outil"):
        by_tool.append({
            "type_outil": tool,
            "mae_modele": round(float(mean_absolute_error(g[target], g["pred"])), 3),
            "mae_baseline_semaine_prec": round(float(mean_absolute_error(g[target], g["demandes_semaine_precedente"])), 3),
            "volume_test": int(len(g)),
        })
    by_tool.sort(key=lambda x: x["mae_modele"])

    by_atelier = []
    for at, g in test.assign(pred=pred).groupby("atelier"):
        by_atelier.append({
            "atelier": at,
            "mae_modele": round(float(mean_absolute_error(g[target], g["pred"])), 3),
            "mae_baseline_semaine_prec": round(float(mean_absolute_error(g[target], g["demandes_semaine_precedente"])), 3),
        })

    # dernières semaines (aperçu prédictions)
    recent = test.assign(prediction=pred.round(2)).tail(24)[
        ["semaine_du", "atelier", "type_outil", "demandes_semaine_precedente", "moyenne_4_semaines_precedentes", "demandes_observees", "prediction"]
    ].copy()
    recent["semaine_du"] = recent["semaine_du"].dt.date.astype(str)

    result = {
        "dataset": "ml/data/demande_hebdo_atelier.csv",
        "source": "OutilFlow_donnees.xlsx (Données)",
        "lignes": int(len(df)),
        "periode": {
            "debut": str(df["semaine_du"].min().date()),
            "fin": str(df["semaine_du"].max().date()),
        },
        "ateliers": sorted(df["atelier"].unique().tolist()),
        "types_outils": sorted(df["type_outil"].unique().tolist()),
        "split": {
            "type": "chronologique_80_20",
            "semaine_coupure": str(pd.Timestamp(cut).date()),
            "train_lignes": int(len(train)),
            "test_lignes": int(len(test)),
        },
        "cible": target,
        "features": feature_cols_num + feature_cols_cat,
        "modele": "HistGradientBoostingRegressor",
        "metriques": {
            "modele": metrics(y_test, pred),
            "baseline_semaine_precedente": metrics(y_test, pred_prev),
            "baseline_moyenne_4_semaines": metrics(y_test, pred_avg4),
        },
        "par_atelier": by_atelier,
        "par_type_outil": by_tool,
        "apercu_predictions": recent.to_dict(orient="records"),
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "demande_atelier.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

    pred_df = test.copy()
    pred_df["prediction"] = pred.round(2)
    pred_df["semaine_du"] = pred_df["semaine_du"].dt.date.astype(str)
    pred_df[[
        "semaine_du", "atelier", "type_outil", "jours_ouverture_prevus", "chantiers_prevus",
        "demandes_semaine_precedente", "moyenne_4_semaines_precedentes", "demandes_observees", "prediction"
    ]].to_csv(OUT_DIR / "demande_atelier_predictions.csv", index=False, encoding="utf-8")

    print(json.dumps(result["metriques"], ensure_ascii=False, indent=2))
    print(f"OK -> {OUT_DIR / 'demande_atelier.json'}")


if __name__ == "__main__":
    main()
