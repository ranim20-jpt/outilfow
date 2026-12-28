"use client";

import { useEffect, useRef, useState } from "react";
import { enregistrerScanQr } from "../actions/qr";

type Attendu = { code: string; label: string };
type Scan = { code: string; heure: string };

type BarcodeDetectorInstance = {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};
type BarcodeDetectorCtor = new (opts: { formats: string[] }) => BarcodeDetectorInstance;

export default function ScannerQr({
  livraisonId,
  attendus,
  scannes,
}: {
  livraisonId: number;
  attendus: Attendu[];
  scannes: Scan[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [message, setMessage] = useState("");
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const arreterCamera = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamera(false);
  };

  useEffect(() => () => arreterCamera(), []);

  const soumettre = (code: string) => {
    if (!code) return;
    if (inputRef.current) inputRef.current.value = code;
    formRef.current?.requestSubmit();
  };

  const demarrerCamera = async () => {
    setMessage("");
    const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Ctor) {
      setMessage("Caméra QR non prise en charge par ce navigateur. Scannez avec votre téléphone et saisissez le code ci-dessous.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCamera(true);
      // Attendre que la vidéo soit montée avant de l'attacher
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => null);
        }
      }, 0);
      const detector = new Ctor({ formats: ["qr_code"] });
      const boucle = async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) {
          rafRef.current = requestAnimationFrame(() => void boucle());
          return;
        }
        try {
          const found = await detector.detect(videoRef.current);
          if (found.length > 0) {
            arreterCamera();
            soumettre(found[0].rawValue);
            return;
          }
        } catch {
          // ignore detected frame errors
        }
        rafRef.current = requestAnimationFrame(() => void boucle());
      };
      rafRef.current = requestAnimationFrame(() => void boucle());
    } catch {
      setMessage("Impossible d’accéder à la caméra. Utilisez la saisie manuelle du code.");
      arreterCamera();
    }
  };

  const deja = new Set(scannes.map((s) => s.code));
  const restants = attendus.filter((a) => !deja.has(a.code));

  return (
    <div className="qr-scanner card">
      <div className="row space" style={{ alignItems: "center" }}>
        <strong>Preuve de livraison par scan QR</strong>
        <span className={`badge ${deja.size >= attendus.length ? "ok" : "warn"}`}>
          {deja.size} / {attendus.length} scannés
        </span>
      </div>
      <p className="muted small" style={{ margin: ".4rem 0" }}>
        Scannez le QR code de chaque article imprimé sur la facture du client. La livraison est confirmée
        automatiquement lorsque tous les articles ont été scannés.
      </p>

      <form ref={formRef} action={enregistrerScanQr} className="row">
        <input type="hidden" name="livraisonId" value={livraisonId} />
        <label style={{ flex: "2 1 240px" }}>
          Code QR (saisie manuelle ou scan)
          <input
            ref={inputRef}
            name="code"
            required
            placeholder="OUTILFLOW|..."
            autoComplete="off"
          />
        </label>
        <button className="btn shrink" type="submit">Valider le scan</button>
        <button
          className="btn secondary shrink"
          type="button"
          onClick={() => (camera ? arreterCamera() : void demarrerCamera())}
        >
          {camera ? "Arrêter la caméra" : "Scanner avec la caméra"}
        </button>
      </form>

      {camera && (
        <div className="qr-video-wrap">
          <video ref={videoRef} className="qr-video" playsInline muted autoPlay />
        </div>
      )}
      {message && <p className="flash error small" style={{ margin: ".6rem 0 0" }}>{message}</p>}

      {scannes.length > 0 && (
        <ul className="small qr-list">
          {scannes.map((s) => (
            <li key={s.code} className="ok">✓ {s.code} <span className="muted">— {new Date(s.heure).toLocaleTimeString("fr-FR")}</span></li>
          ))}
        </ul>
      )}

      {restants.length > 0 && (
        <details className="qr-details small">
          <summary>Voir les {restants.length} code(s) QR à scanner</summary>
          <ul>
            {restants.map((a) => (
              <li key={a.code}>
                <strong>{a.label}</strong> : <code>{a.code}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
