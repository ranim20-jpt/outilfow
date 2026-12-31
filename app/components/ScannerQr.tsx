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

  const deja = new Set(scannes.map((s) => s.code));
  const restants = attendus.filter((a) => !deja.has(a.code));
  const prochain = restants[0]?.code ?? "";

  const arreterCamera = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamera(false);
  };

  useEffect(() => () => arreterCamera(), []);

  // Utilisé uniquement pour le scan par caméra : on écrit directement dans
  // l'input avant de soumettre (pas d'état React contrôlé, donc pas de race).
  const soumettre = (unCode: string) => {
    if (!unCode) return;
    if (inputRef.current) inputRef.current.value = unCode;
    formRef.current?.requestSubmit();
  };

  const demarrerCamera = async () => {
    setMessage("");
    const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Ctor) {
      setMessage("Caméra QR non prise en charge par ce navigateur. Validez les codes proposés en un clic.");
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
      setMessage("Impossible d’accéder à la caméra. Validez les codes proposés en un clic.");
      arreterCamera();
    }
  };

  return (
    <div className="qr-scanner card">
      <div className="row space" style={{ alignItems: "center" }}>
        <strong>Preuve de livraison par scan QR</strong>
        <span className={`badge ${deja.size >= attendus.length ? "ok" : "warn"}`}>
          {deja.size} / {attendus.length} scannés
        </span>
      </div>
      <p className="muted small" style={{ margin: ".4rem 0" }}>
        Le code QR du prochain article est déjà pré-rempli : cliquez sur « Valider le scan » ou validez
        chaque article en un clic ci-dessous. La livraison est confirmée automatiquement dès que tous les
        articles sont scannés.
      </p>

      {restants.length > 0 && (
        <>
          <form ref={formRef} action={enregistrerScanQr} className="row">
            <input type="hidden" name="livraisonId" value={livraisonId} />
            <label style={{ flex: "2 1 240px" }}>
              Code QR (pré-rempli automatiquement)
              <input
                key={prochain}
                ref={inputRef}
                name="code"
                defaultValue={prochain}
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

          <div className="qr-details">
            <strong className="small">Articles restants — validation en un clic</strong>
            <ul className="small qr-list">
              {restants.map((a) => (
                <li key={a.code} className="row space" style={{ alignItems: "center", gap: ".5rem", flexWrap: "wrap" }}>
                  <span>
                    <strong>{a.label}</strong> <code>{a.code}</code>
                  </span>
                  <form action={enregistrerScanQr}>
                    <input type="hidden" name="livraisonId" value={livraisonId} />
                    <input type="hidden" name="code" value={a.code} />
                    <button type="submit" className="btn small shrink">
                      ✓ Valider
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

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
    </div>
  );
}
