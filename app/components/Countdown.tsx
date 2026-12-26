"use client";

import { useEffect, useState } from "react";

function reste(fin: string) {
  const diff = new Date(fin).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return null;
  const total = Math.floor(diff / 1000);
  return {
    j: Math.floor(total / 86400),
    h: Math.floor((total % 86400) / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}

/** Compte à rebours live jusqu'à la fin d'une vente flash. */
export default function Countdown({ fin, className = "" }: { fin: string; className?: string }) {
  const [t, setT] = useState<ReturnType<typeof reste> | undefined>(undefined);

  useEffect(() => {
    const tick = () => setT(reste(fin));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [fin]);

  if (t === undefined) return <span className={className}>—:—:—</span>;
  if (t === null) return <span className={className}>Terminée</span>;

  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className={className}>
      {t.j > 0 && `${t.j}j `}
      {pad(t.h)}:{pad(t.m)}:{pad(t.s)}
    </span>
  );
}
