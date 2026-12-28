export type PointGeo = { latitude: number; longitude: number };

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
