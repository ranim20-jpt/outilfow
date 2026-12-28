"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

const CLE = "outilflow-theme";

/** Bascule clair / sombre mémorisée dans le navigateur. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");
  const [pret, setPret] = useState(false);

  useEffect(() => {
    const actuel = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(actuel);
    setPret(true);
  }, []);

  const basculer = () => {
    const suivant: Theme = theme === "dark" ? "light" : "dark";
    setTheme(suivant);
    document.documentElement.dataset.theme = suivant;
    try {
      localStorage.setItem(CLE, suivant);
    } catch {
      // stockage indisponible : le thème reste actif pour cette page
    }
  };

  const sombre = theme === "dark";

  return (
    <button
      type="button"
      className="icon-link theme-toggle"
      onClick={basculer}
      title={sombre ? "Passer en mode clair" : "Passer en mode sombre"}
      aria-label={sombre ? "Passer en mode clair" : "Passer en mode sombre"}
      aria-pressed={pret ? sombre : undefined}
    >
      {sombre ? (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
      <span className="sr-only">{sombre ? "Mode clair" : "Mode sombre"}</span>
    </button>
  );
}
