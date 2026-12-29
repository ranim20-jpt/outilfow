"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { marquerNotificationsClientesLues } from "../actions/notifications";

type Item = {
  id: number;
  title?: string | null;
  message: string;
  date: string;
  badge?: string;
  tone?: "warn" | "danger" | "promo" | "info";
};

export default function NotifDropdown({
  label,
  href,
  count,
  items,
  emptyMessage,
  danger = false,
  markRead = false,
}: {
  label: string;
  href: string;
  count: number;
  items: Item[];
  emptyMessage: string;
  danger?: boolean;
  markRead?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open || !markRead || count === 0) return;
    marquerNotificationsClientesLues()
      .then(() => router.refresh())
      .catch(() => null);
  }, [open, markRead, count, router]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="notif-dropdown" ref={root}>
      <button
        type="button"
        className="icon-link"
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="icon-wrap">
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 17H5l1.5-2V11a5.5 5.5 0 1 1 11 0v4L19 17h-4z" />
            <path d="M10 17a2 2 0 0 0 4 0" />
          </svg>
          {count > 0 && <span className={`icon-badge ${danger ? "danger" : ""}`}>{count}</span>}
        </span>
        <span className="sr-only">{label}</span>
      </button>

      {open && (
        <div className="notif-panel" role="dialog" aria-label={label}>
          <div className="notif-panel-head">
            <strong>{label}</strong>
            {count > 0 && <span className="muted small">{count}</span>}
          </div>
          <div className="notif-panel-body">
            {items.length === 0 ? (
              <p className="muted small" style={{ margin: 0, padding: ".35rem 0" }}>
                {emptyMessage}
              </p>
            ) : (
              items.map((n) => (
                <div key={n.id} className="notif-panel-item">
                  <div className="notif-panel-top">
                    {n.badge && (
                      <span
                        className={`badge ${
                          n.tone === "danger" ? "bad" : n.tone === "warn" ? "warn" : n.tone === "promo" ? "gros" : ""
                        }`}
                      >
                        {n.badge}
                      </span>
                    )}
                    <span className="muted small">{n.date}</span>
                  </div>
                  {n.title && <div className="notif-panel-title">{n.title}</div>}
                  <div className="notif-panel-msg">{n.message}</div>
                </div>
              ))
            )}
          </div>
          <div className="notif-panel-foot">
            <Link href={href} className="btn secondary small" onClick={() => setOpen(false)}>
              Voir tout
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
