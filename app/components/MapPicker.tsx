"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";

// Centre de Nabeul : point de départ de la carte (le client peut déplacer le repère)
const NABEUL: [number, number] = [36.4513, 10.7356];

type Coords = { lat: number; lng: number };

// Les positions estimées par IP/Wi-Fi (souvent à plusieurs centaines de mètres)
// ne sont pas enregistrées : elles donnent une fausse adresse de livraison.
const PRECISION_MAX_M = 100;
const PRECISION_CIBLE_M = 30;
const DUREE_MAX_RECHERCHE_MS = 20000;

/**
 * Carte OpenStreetMap permettant au client de placer le repère exact de
 * livraison. Les coordonnées sont envoyées avec le formulaire dans les champs
 * cachés `latitude` / `longitude` et transmises au parent pour mettre à jour
 * l'adresse de livraison automatiquement.
 */
export default function MapPicker({
  onPositionChange,
}: {
  onPositionChange?: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const placerRef = useRef<((lat: number, lng: number) => void) | null>(null);
  const watchRef = useRef<number | null>(null);
  const onPositionChangeRef = useRef(onPositionChange);
  onPositionChangeRef.current = onPositionChange;
  const [mapReady, setMapReady] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [message, setMessage] = useState("");
  const [rechercheGps, setRechercheGps] = useState(false);

  const annulerRecherche = () => {
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    setRechercheGps(false);
  };

  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | null = null;
    let marker: Marker | null = null;

    (async () => {
      const module = await import("leaflet");
      const L = module.default ?? module;
      if (cancelled || !containerRef.current) return;

      map = L.map(containerRef.current, { scrollWheelZoom: false }).setView(NABEUL, 12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      const icon = L.divIcon({
        className: "map-pin",
        html: "<span></span>",
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });

      const placer = (lat: number, lng: number) => {
        if (!map) return;
        if (marker) {
          marker.setLatLng([lat, lng]);
        } else {
          marker = L.marker([lat, lng], { icon, draggable: true }).addTo(map);
          marker.on("dragend", () => {
            if (watchRef.current !== null) annulerRecherche();
            const p = marker!.getLatLng();
            setCoords({ lat: p.lat, lng: p.lng });
            setMessage("Repère déplacé : l’adresse de livraison est mise à jour.");
            onPositionChangeRef.current?.(p.lat, p.lng);
          });
          markerRef.current = marker;
        }
        setCoords({ lat, lng });
        setMessage("");
        onPositionChangeRef.current?.(lat, lng);
      };

      map.on("click", (e) => {
        // Un déplacement manuel annule la recherche GPS en cours.
        if (watchRef.current !== null) annulerRecherche();
        placer(e.latlng.lat, e.latlng.lng);
        setMessage("Repère placé : l’adresse de livraison est mise à jour.");
      });
      mapRef.current = map;
      placerRef.current = placer;
      map.whenReady(() => {
        if (!cancelled) {
          map?.invalidateSize();
          setMapReady(true);
        }
      });
      setTimeout(() => {
        if (!cancelled) map?.invalidateSize();
      }, 150);
    })();

    return () => {
      cancelled = true;
      if (watchRef.current !== null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
      placerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La recherche GPS ne démarre qu'une fois la carte initialisée : sans cela,
  // les coordonnées étaient affichées mais jamais appliquées à la carte ni au formulaire.
  useEffect(() => {
    if (!rechercheGps || !mapReady) return;
    if (!("geolocation" in navigator)) {
      setMessage("La géolocalisation n’est pas disponible dans ce navigateur.");
      setRechercheGps(false);
      return;
    }
    if (!window.isSecureContext) {
      setMessage("La géolocalisation nécessite une page sécurisée (HTTPS) ou localhost.");
      setRechercheGps(false);
      return;
    }

    setMessage("Activation du GPS haute précision…");
    const debut = Date.now();
    let meilleurePrecision: number | null = null;
    let positionPrecise = false;

    const terminer = () => {
      if (watchRef.current !== null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      setRechercheGps(false);
    };

    watchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const metres = Number.isFinite(accuracy) ? Math.round(accuracy) : null;
        if (metres !== null) {
          meilleurePrecision = meilleurePrecision === null ? metres : Math.min(meilleurePrecision, metres);
        }

        // Position grossière (IP, Wi-Fi, tour cellulaire) : on ne l'enregistre pas.
        if (metres === null || metres > PRECISION_MAX_M) {
          setMessage(
            `Position approximative (précision ≈ ${metres ?? "?"} m) ignorée : activez le GPS haute précision du téléphone ou cliquez sur votre adresse sur la carte.`,
          );
        } else {
          positionPrecise = true;
          const map = mapRef.current;
          map?.invalidateSize();
          map?.setView([latitude, longitude], metres <= 35 ? 18 : 17);
          placerRef.current?.(latitude, longitude);
          if (metres <= PRECISION_CIBLE_M) {
            terminer();
            setMessage(
              `Position GPS précise (≈ ${metres} m). L’adresse de livraison a été mise à jour depuis la carte ; ajustez le repère si besoin.`,
            );
            return;
          }
          setMessage(`Position GPS reçue (≈ ${metres} m) : recherche d’un point plus précis…`);
        }

        if (Date.now() - debut >= DUREE_MAX_RECHERCHE_MS) {
          terminer();
          if (!positionPrecise) {
            setMessage(
              `Aucune position GPS précise obtenue (meilleure ≈ ${meilleurePrecision ?? "?"} m) : activez le GPS du téléphone ou cliquez sur votre adresse sur la carte.`,
            );
          }
        }
      },
      (err) => {
        terminer();
        if (err.code === err.PERMISSION_DENIED) {
          setMessage("Localisation refusée : autorisez la position du navigateur, ou cliquez sur la carte.");
        } else if (err.code === err.TIMEOUT) {
          setMessage("Localisation trop lente : activez le GPS/réseau, ou cliquez sur la carte.");
        } else {
          setMessage("Position GPS indisponible : activez le GPS du téléphone, ou cliquez sur la carte.");
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 },
    );

    return () => {
      if (watchRef.current !== null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
    };
  }, [rechercheGps, mapReady]);

  function basculerGps() {
    if (rechercheGps) {
      annulerRecherche();
      setMessage("Recherche GPS arrêtée. Cliquez sur la carte pour placer le repère.");
    } else {
      setMessage("Préparation de la carte…");
      setRechercheGps(true);
    }
  }

  return (
    <div className="map-field">
      <div ref={containerRef} className="map-picker" role="application" aria-label="Carte de localisation" />
      <div className="map-tools">
        <button type="button" className="btn secondary small shrink" onClick={basculerGps}>
          {rechercheGps ? "⏹ Arrêter la recherche GPS" : "📍 Utiliser ma position"}
        </button>
        <span className="muted small">
          {coords
            ? `Repère : ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
            : "Cliquez sur la carte pour placer le repère exact de livraison."}
          {message ? ` · ${message}` : ""}
        </span>
      </div>
      <input type="hidden" name="latitude" value={coords?.lat ?? ""} />
      <input type="hidden" name="longitude" value={coords?.lng ?? ""} />
    </div>
  );
}
