"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { EqualizerLoader } from "@/components/ui/EqualizerLoader";
import {
  getSavingServerSnapshot,
  getSavingSnapshot,
  installSavingTracker,
  subscribeSaving,
} from "@/lib/saving-tracker";

/** Overlay only appears if a save is still running after this long (no flash for instant saves). */
const SHOW_DELAY_MS = 350;
/** Once shown, stay at least this long so it never blinks. */
const MIN_VISIBLE_MS = 600;
/** How long the bar rests at 100% before hiding. */
const FINISH_HOLD_MS = 400;

/**
 * Shows the shared EqualizerLoader whenever a write request (POST/PUT/PATCH/DELETE
 * to /api/*) is in flight. Mounted once in the root layout.
 */
export function SavingProvider({ children }: { children: React.ReactNode }) {
  const saving = useSyncExternalStore(subscribeSaving, getSavingSnapshot, getSavingServerSnapshot);
  const [visible, setVisible] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => installSavingTracker(window), []);

  useEffect(() => {
    if (saving.active > 0) {
      setFinishing(false);
      if (visible) return;
      const t = setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, SHOW_DELAY_MS);
      return () => clearTimeout(t);
    }

    if (!visible) return;
    setFinishing(true);
    const wait = Math.max(FINISH_HOLD_MS, MIN_VISIBLE_MS - (Date.now() - shownAt.current));
    const t = setTimeout(() => {
      setVisible(false);
      setFinishing(false);
    }, wait);
    return () => clearTimeout(t);
  }, [saving.active, visible]);

  return (
    <>
      {children}
      {visible && (
        <EqualizerLoader
          label={saving.label}
          sublabel="Please keep this page open"
          progress={finishing ? 100 : undefined}
        />
      )}
    </>
  );
}
