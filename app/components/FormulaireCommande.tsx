"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FRAIS_LIVRAISON, GOUVERNORATS } from "@/lib/constants";
import { dt } from "@/lib/format";
import MapPicker from "./MapPicker";
import { validerCommande } from "../actions/panier";
import { adresseDepuisPosition } from "../actions/geo";

type Mode = "RETRAIT" | "LIVRAISON" | "";
type Paiement = "EN_LIGNE" | "A_LA_LIVRAISON" | "";

/**
 * Formulaire de validation de commande.
 *
 * Aucun mode n'est coché par défaut : le client doit choisir explicitement le
 * retrait ou la livraison. Les champs de livraison n'apparaissent que lorsque
 * « Livraison à domicile » est sélectionné, ce qui évite qu'une commande soit
 * enregistrée en retrait alors que le client a saisi une adresse.
 * L'adresse, la ville et le gouvernorat sont remplis automatiquement dès que
 * le repère est placé ou déplacé sur la carte (ou trouvé par GPS précis).
 */
export default function FormulaireCommande({
  sousTotal,
  adresse: adresseInitiale,
}: {
  sousTotal: string;
  adresse: string;
}) {
  const [mode, setMode] = useState<Mode>("");
  const [paiement, setPaiement] = useState<Paiement>("");
  const [adresse, setAdresse] = useState(adresseInitiale);
  const [ville, setVille] = useState("");
  const [gouvernorat, setGouvernorat] = useState("");
  const [messageAdresse, setMessageAdresse] = useState("");
  const [majEnCours, setMajEnCours] = useState(false);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqRef = useRef(0);
  const dernierePositionRef = useRef<{ lat: number; lng: number } | null>(null);
  const saisieManuelleRef = useRef(false);

  const mettreAJourDepuisCarte = useCallback(async (lat: number, lng: number) => {
    const req = ++reqRef.current;
    setMajEnCours(true);
    setMessageAdresse("Recherche de l’adresse à partir de la carte…");
    try {
      const trouve = await adresseDepuisPosition(lat, lng);
      if (req !== reqRef.current) return;
      if (saisieManuelleRef.current) {
        setMessageAdresse("Adresse saisie manuellement conservée.");
        return;
      }
      if (trouve) {
        if (trouve.adresse) setAdresse(trouve.adresse);
        if (trouve.ville) setVille(trouve.ville);
        if (trouve.gouvernorat) setGouvernorat(trouve.gouvernorat);
        setMessageAdresse(
          trouve.adresse || trouve.ville
            ? "Adresse de livraison mise à jour automatiquement depuis la carte (modifiable)."
            : "Repère enregistré : complétez l’adresse et le gouvernorat.",
        );
      } else {
        setMessageAdresse("Repère enregistré : complétez l’adresse si elle ne s’affiche pas automatiquement.");
      }
    } catch {
      if (req === reqRef.current) {
        setMessageAdresse("Repère enregistré : complétez l’adresse manuellement.");
      }
    } finally {
      if (req === reqRef.current) setMajEnCours(false);
    }
  }, []);

  const surPosition = useCallback(
    (lat: number, lng: number) => {
      dernierePositionRef.current = { lat, lng };
      saisieManuelleRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void mettreAJourDepuisCarte(lat, lng), 450);
    },
    [mettreAJourDepuisCarte],
  );

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const marquerSaisieManuelle = () => {
    saisieManuelleRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
  };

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
          Payer maintenant par carte bancaire (facture immédiate)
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
              <select
                name="gouvernorat"
                value={gouvernorat}
                onChange={(e) => {
                  marquerSaisieManuelle();
                  setGouvernorat(e.target.value);
                }}
                required
              >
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
              <input
                name="ville"
                placeholder="Ex. Nabeul, Hammamet, Tunis…"
                value={ville}
                onChange={(e) => {
                  marquerSaisieManuelle();
                  setVille(e.target.value);
                }}
                required
                minLength={2}
              />
            </label>
          </div>
          <label>
            Adresse de livraison
            <textarea
              name="adresse"
              rows={2}
              value={adresse}
              onChange={(e) => {
                marquerSaisieManuelle();
                setAdresse(e.target.value);
              }}
              required
              minLength={5}
            />
          </label>
          <div className="map-block">
            <strong>Position exacte (recommandé)</strong>
            <p className="muted small" style={{ margin: 0 }}>
              Utilisez « Utiliser ma position » (GPS précis) ou cliquez / déplacez le repère sur la carte :
              l’adresse de livraison, la ville et le gouvernorat se mettent à jour automatiquement.
            </p>
            <MapPicker onPositionChange={surPosition} />
            <div className="row space small" style={{ marginTop: ".5rem", alignItems: "center" }}>
              <span className="muted">
                {majEnCours ? "Recherche de l’adresse depuis la carte…" : messageAdresse}
              </span>
              {dernierePositionRef.current && !majEnCours && (
                <button
                  type="button"
                  className="btn secondary small shrink"
                  onClick={() => {
                    const p = dernierePositionRef.current;
                    if (p) void mettreAJourDepuisCarte(p.lat, p.lng);
                  }}
                >
                  ↻ Actualiser l’adresse
                </button>
              )}
            </div>
          </div>
        </>
      )}

      <div className="resume-total small">
        <div><span>Total articles</span><strong>{sousTotal}</strong></div>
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
                (parseFloat(sousTotal) || 0) + (mode === "LIVRAISON" ? FRAIS_LIVRAISON : 0),
              ),
            )}
          </strong>
        </div>
      </div>
      <button className="btn" type="submit">
        {paiement === "EN_LIGNE" ? "Valider et payer par carte" : "Valider la commande"}
      </button>
    </form>
  );
}
