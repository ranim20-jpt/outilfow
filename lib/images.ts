import fs from "node:fs";
import path from "node:path";

/**
 * Photos locales versionnées dans public/produits (nommées `<id>-....jpg`).
 * Le seed s'en sert pour attribuer à chaque produit sa vraie photo, y compris
 * sur un clone frais où la base SQLite n'est pas versionnée.
 */
let cachePhotos: string[] | null = null;

function photosLocales(): string[] {
  if (cachePhotos) return cachePhotos;
  const dossier = path.join(process.cwd(), "public", "produits");
  try {
    cachePhotos = fs
      .readdirSync(dossier)
      .filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  } catch {
    cachePhotos = [];
  }
  return cachePhotos;
}

export function imageProduit(id: number, categorieId: number): string {
  const fichier = photosLocales().find((f) => f.startsWith(`${id}-`));
  return fichier
    ? `/produits/${fichier}`
    : `https://picsum.photos/seed/outilflow-${categorieId}-${id}/800/600`;
}

/** Image d'illustration pour une catégorie. */
export function imageCategorie(id: number): string {
  return `https://picsum.photos/seed/outilflow-cat-${id}/800/500`;
}

/** Image de fond utilisée pour la bannière d'accueil. */
export const imageHero =
  "https://picsum.photos/seed/outilflow-hero/1600/700";
