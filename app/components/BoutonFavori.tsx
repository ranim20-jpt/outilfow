import { basculerFavori } from "../actions/favoris";

type Props = {
  produitId: number;
  favori: boolean;
  retour: string;
  className?: string;
  petit?: boolean;
};

export default function BoutonFavori({ produitId, favori, retour, className = "", petit = false }: Props) {
  return (
    <form action={basculerFavori} className={`favori-form ${className}`}>
      <input type="hidden" name="produitId" value={produitId} />
      <input type="hidden" name="retour" value={retour} />
      <button
        type="submit"
        className={`favori-btn${favori ? " actif" : ""}${petit ? " petit" : ""}`}
        title={favori ? "Retirer des favoris" : "Ajouter aux favoris"}
        aria-label={favori ? "Retirer des favoris" : "Ajouter aux favoris"}
      >
        <svg viewBox="0 0 24 24" width={petit ? 17 : 20} height={petit ? 17 : 20} fill={favori ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      </button>
    </form>
  );
}
