import { GOUVERNORATS } from "./constants";

export type PointGeo = { latitude: number; longitude: number };

export type AdresseGeo = { adresse: string; ville: string; gouvernorat: string };

/** Distance à vol d'oiseau en kilomètres entre deux points GPS. */
export function distanceKm(a: PointGeo, b: PointGeo): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Ordonne une tournée par zone (Nabeul d'abord) puis par proximité GPS (plus proche voisin). */
export function ordonnerTournee<
  T extends { latitude: number | null; longitude: number | null; zoneNabeul: boolean },
>(items: T[], depart: PointGeo): { item: T; distanceKm: number | null }[] {
  const reste = [...items];
  const ordonne: { item: T; distanceKm: number | null }[] = [];
  let position = depart;

  while (reste.length > 0) {
    // Nabeul en priorité, puis les points géolocalisés les plus proches
    reste.sort((a, b) => {
      if (a.zoneNabeul !== b.zoneNabeul) return a.zoneNabeul ? -1 : 1;
      const aGps = a.latitude !== null && a.longitude !== null;
      const bGps = b.latitude !== null && b.longitude !== null;
      if (aGps !== bGps) return aGps ? -1 : 1;
      if (!aGps || !bGps) return 0;
      return distanceKm(position, a as PointGeo) - distanceKm(position, b as PointGeo);
    });
    const suivant = reste.shift()!;
    const d =
      suivant.latitude !== null && suivant.longitude !== null
        ? distanceKm(position, suivant as PointGeo)
        : null;
    ordonne.push({ item: suivant, distanceKm: d });
    if (suivant.latitude !== null && suivant.longitude !== null) {
      position = suivant as PointGeo;
    }
  }
  return ordonne;
}

/**
 * Convertit une adresse postale tunisienne en coordonnées GPS via Nominatim
 * (OpenStreetMap). Utilisé uniquement si le client n'a pas placé son repère
 * sur la carte. En cas d'échec (réseau, quota, adresse introuvable) on renvoie
 * `null` : la livraison reste valide, seule la carte n'est pas affichée.
 */
export async function geocoderAdresse(
  adresse: string,
  ville: string,
  gouvernorat: string,
): Promise<PointGeo | null> {
  const q = [adresse, ville, gouvernorat, "Tunisie"].filter(Boolean).join(", ");
  if (!q.trim()) return null;

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("countrycodes", "tn");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "OutilFlow/1.0 (quincaillerie Bochtiba, Nabeul)",
        "Accept-Language": "fr",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const premier = data[0];
    if (!premier?.lat || !premier.lon) return null;
    const latitude = Number(premier.lat);
    const longitude = Number(premier.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return { latitude, longitude };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Retire les accents pour comparer les noms de gouvernorats renvoyés par OpenStreetMap. */
function normaliser(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function correspondGouvernorat(texte: string): string | null {
  const n = normaliser(texte);
  for (const g of [...GOUVERNORATS].sort((a, b) => b.length - a.length)) {
    const ng = normaliser(g);
    const re = new RegExp(`(^|[^a-z])${ng.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`);
    if (re.test(n)) return g;
  }
  return null;
}

function gouvernoratDepuis(champs: Record<string, string>, displayName: string): string {
  for (const cle of ["governorate", "state", "region", "county"]) {
    const g = champs[cle] ? correspondGouvernorat(champs[cle]) : null;
    if (g) return g;
  }
  // En dernier recours, on examine chaque segment de l'adresse affichée
  // (évite d'associer « Tunisie » au gouvernorat de Tunis).
  for (const segment of displayName.split(",")) {
    const g = correspondGouvernorat(segment);
    if (g) return g;
  }
  return "";
}

/**
 * Convertit un point GPS (repère carte ou position GPS précise) en adresse,
 * ville et gouvernorat via Nominatim (reverse geocoding). Renvoie `null` si
 * le service est indisponible : le repère reste utilisable et l'adresse saisie
 * par le client est conservée.
 */
export async function reverseGeocoderPoint(
  latitude: number,
  longitude: number,
): Promise<AdresseGeo | null> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("zoom", "18");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", "fr");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "OutilFlow/1.0 (quincaillerie Bochtiba, Nabeul)",
        "Accept-Language": "fr",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };
    const a: Record<string, string> = {};
    for (const [k, v] of Object.entries(data.address ?? {})) {
      if (typeof v === "string") a[k] = v;
    }
    const displayName = data.display_name ?? "";

    const parties = displayName
      .split(",")
      .map((x) => x.trim())
      .filter((x) => x && !/^(tunisie|[0-9]{4}|gouvernorat .*|délégation .*)$/i.test(x));
    const adresseAffichee = parties.slice(0, 4).join(", ");

    const numero = a.house_number ?? "";
    const voie = a.road ?? a.pedestrian ?? a.residential ?? a.footway ?? a.square ?? "";
    const quartier =
      a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district ?? a.hamlet ?? "";
    let adresse = [numero, voie].filter(Boolean).join(" ");
    if (quartier && !adresse.toLowerCase().includes(quartier.toLowerCase())) {
      adresse = [adresse, quartier].filter(Boolean).join(", ");
    }
    // Sans numéro ni nom de rue, le libellé OpenStreetMap donne une adresse plus complète.
    if (!voie || !adresse) adresse = adresseAffichee || adresse;

    const ville =
      a.city ?? a.town ?? a.village ?? a.municipality ?? a.suburb ?? a.neighbourhood ?? "";
    const gouvernorat = gouvernoratDepuis(a, displayName);
    if (!adresse && !ville && !gouvernorat) return null;
    return { adresse, ville, gouvernorat };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
