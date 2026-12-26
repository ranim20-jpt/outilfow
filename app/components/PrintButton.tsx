"use client";

/** Bouton d'impression / enregistrement PDF de la facture. */
export default function PrintButton() {
  return (
    <button type="button" className="btn" onClick={() => window.print()}>
      Imprimer / Enregistrer en PDF
    </button>
  );
}
