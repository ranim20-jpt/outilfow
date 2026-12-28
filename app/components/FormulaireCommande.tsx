"use client";

import { useState } from "react";
import { FRAIS_LIVRAISON, GOUVERNORATS } from "@/lib/constants";
import { dt } from "@/lib/format";
import MapPicker from "./MapPicker";
import { validerCommande } from "../actions/panier";

type Mode = "RETRAIT" | "LIVRAISON" | "";
type Paiement = "EN_LIGNE" | "A_LA_LIVRAISON" | "";

/**
 * Formulaire de validation de commande.
 *
 * Aucun mode n'est coché par défaut : le client doit choisir explicitement le
 * retrait ou la livraison. Les champs de livraison n'apparaissent que lorsque
 * « Livraison à domicile » est sélectionné, ce qui évite qu'une commande soit
 * enregistrée en retrait alors que le client a saisi une adresse.
 */
export default function FormulaireCommande({
  sousTotal,
  adresse,
  remisePromo,
  totalArticles,
  codePromo,
}: {
  sousTotal: string;
  adresse: string;
  remisePromo?: string;
  totalArticles?: string;
  codePromo?: string | null;
}) {
  const [mode, setMode] = useState<Mode>("");
  const [paiement, setPaiement] = useState<Paiement>("");

  const libelleSurPlace =
    mode === "RETRAIT" ? "Payer au retrait en magasin" : "Payer à la livraison";

  return (
    <form action={validerCommande} className="stack wide card">
      <fieldset className="mode-choice">
        <legend>Mode de récupération</legend>
        <label>
          <input
            type="radio"
            name="mode"
            value="RETRAIT"
            required
            checked={mode === "RETRAIT"}
            onChange={() => setMode("RETRAIT")}
          />
          Retrait en magasin (gratuit)
        </label>
        <label>
          <input
            type="radio"
            name="mode"
            value="LIVRAISON"
            required
            checked={mode === "LIVRAISON"}
            onChange={() => setMode("LIVRAISON")}
          />
          Livraison à domicile (frais : {dt(FRAIS_LIVRAISON)})
        </label>
      </fieldset>

      {mode === "" && (
        <p className="muted small" style={{ margin: 0 }}>
          Choisissez « Retrait en magasin » ou « Livraison à domicile » pour continuer.
        </p>
      )}

      <fieldset className="mode-choice">
        <legend>Paiement</legend>
        <label>
          <input
            type="radio"
            name="paiement"
            value="EN_LIGNE"
            required
            checked={paiement === "EN_LIGNE"}
            onChange={() => setPaiement("EN_LIGNE")}
          />
          Payer maintenant par carte bancaire avec Stripe (facture immédiate)
        </label>
        <label>
          <input
            type="radio"
            name="paiement"
            value="A_LA_LIVRAISON"
            required
            checked={paiement === "A_LA_LIVRAISON"}
            onChange={() => setPaiement("A_LA_LIVRAISON")}
          />
          {libelleSurPlace}
        </label>
      </fieldset>

      {paiement === "" && (
        <p className="muted small" style={{ margin: 0 }}>
          Choisissez le mode de paiement pour continuer.
        </p>
      )}

      {mode === "LIVRAISON" && (
        <>
          <div className="row">
            <label>
              Gouvernorat
              <select name="gouvernorat" defaultValue="" required>
                <option value="">— Choisir —</option>
                {GOUVERNORATS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ville / localité
              <input name="ville" placeholder="Ex. Nabeul, Hammamet, Tunis…" required minLength={2} />
            </label>
          </div>
          <label>
            Adresse de livraison
            <textarea name="adresse" rows={2} defaultValue={adresse} required minLength={5} />
          </label>
          <div className="map-block">
            <strong>Position exacte (recommandé)</strong>
            <p className="muted small" style={{ margin: 0 }}>
              Placez le repère sur votre adresse : le livreur verra la localisation réelle sur la carte.
            </p>
            <MapPicker />
          </div>
        </>
      )}

      <div className="resume-total small">
        <div><span>Sous-total articles</span><span>{sousTotal}</span></div>
        {remisePromo && (
          <div className="promo-line">
            <span>Code promo {codePromo ? `(${codePromo})` : ""}</span>
            <span>-{remisePromo}</span>
          </div>
        )}
        <div><span>Total articles</span><strong>{totalArticles ?? sousTotal}</strong></div>
        <div>
          <span>Frais de livraison</span>
          <span>{mode === "LIVRAISON" ? dt(FRAIS_LIVRAISON) : "Gratuit (retrait)"}</span>
        </div>
        <div className="resume-grand">
          <span>Total estimé</span>
          <strong>
            {dt(
              Math.max(
                0,
                (parseFloat(totalArticles ?? sousTotal) || 0) +
                  (mode === "LIVRAISON" ? FRAIS_LIVRAISON : 0),
              ),
            )}
          </strong>
        </div>
      </div>
      <button className="btn" type="submit">
        {paiement === "EN_LIGNE" ? "Valider et payer avec Stripe" : "Valider la commande"}
      </button>
    </form>
  );
}
