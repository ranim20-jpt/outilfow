"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { marquerNotificationsClientesLues } from "../actions/notifications";

/** À monter sur la page Notifications : le badge du header disparaît dès la consultation. */
export default function MarquerNotifsLues() {
  const router = useRouter();
  const demarre = useRef(false);

  useEffect(() => {
    if (demarre.current) return;
    demarre.current = true;
    marquerNotificationsClientesLues()
      .then(() => router.refresh())
      .catch(() => null);
  }, [router]);

  return null;
}
