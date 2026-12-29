"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";

// Centre de Nabeul : point de départ de la carte (le client peut déplacer le repère)
const NABEUL: [number, number] = [36.4513, 10.7356];

type Coords = { lat: number; lng: number };

const PRECISION_CIBLE_M = 35;
const DUREE_MAX_RECHERCHE_MS = 15000;

/**
 * Carte OpenStreetMap permettant au client de placer le repère exact de
 * livraison. Les coordonnées sont envoyées avec le formulaire dans les champs
 * cachés `latitude` / `longitude`.
 */
export default function MapPicker() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const placerRef = useRef<((lat: number, lng: number) => void) | null>(null);
  const watchRef = useRef<number | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [message, setMessage] = useState("");
  const [rechercheGps, setRechercheGps] = useState(false);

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
            const p = marker!.getLatLng();
            setCoords({ lat: p.lat, lng: p.lng });
            setMessage("");
          });
          markerRef.current = marker;
        }
        setCoords({ lat, lng });
        setMessage("");
      };

      map.on("click", (e) => {
        // Un déplacement manuel annule la recherche GPS en cours.
        if (watchRef.current !== null) {
          navigator.geolocation.clearWatch(watchRef.current);
          watchRef.current = null;
          setRechercheGps(false);
        }
        placer(e.latlng.lat, e.latlng.lng);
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

    setMessage("Recherche de votre position GPS précise…");
    const debut = Date.now();
    const appliquer = (lat: number, lng: number, precision: number | null) => {
      const map = mapRef.current;
      map?.invalidateSize();
      map?.setView([lat, lng], precision !== null && precision <= 30 ? 18 : 16);
      placerRef.current?.(lat, lng);
      const metres = precision !== null ? Math.round(precision) : null;
      if (metres !== null && metres <= PRECISION_CIBLE_M) {
        setMessage(`Position GPS utilisée (précision ≈ ${metres} m). Ajustez le repère si besoin.`);
      } else if (metres !== null && metres > 100) {
        setMessage(
          `Position approximative (précision ≈ ${metres} m) : activez le GPS du téléphone ou déplacez le repère sur votre adresse exacte.`,
        );
      } else {
        setMessage("Position GPS utilisée. Ajustez le repère si besoin.");
      }
    };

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
        appliquer(latitude, longitude, accuracy);
        if (accuracy <= PRECISION_CIBLE_M || Date.now() - debut >= DUREE_MAX_RECHERCHE_MS) {
          terminer();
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
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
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
      setRechercheGps(false);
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
