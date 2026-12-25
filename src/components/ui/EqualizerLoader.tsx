"use client";

import { useEffect, useState } from "react";

export interface EqualizerLoaderProps {
  /** Text shown under the bars. */
  label?: string;
  /** Optional smaller line under the label. */
  sublabel?: string;
  /**
   * Real progress, 0–100. When omitted, an estimated percentage is shown that
   * advances in steps with pauses and holds at 95% until the loader is unmounted.
   */
  progress?: number;
}

// Brand palette (see tailwind.config.ts): navy primary, amber accent, navy tints.
const BARS = [
  { color: "#14213D", delay: "0s" },
  { color: "#E8A33D", delay: "0.3s" },
  { color: "#14213D", delay: "0.6s" },
  { color: "#E8A33D", delay: "0.9s" },
  { color: "#14213D", delay: "1.2s" },
];

const TICK_MS = 700;
const MAX_ESTIMATE = 95;

/** Estimated percentage that climbs in bursts, then pauses for a couple of ticks. */
function useEstimatedProgress(enabled: boolean): number {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let tick = 0;
    const id = setInterval(() => {
      tick += 1;
      // 2 ticks of movement, then 2 ticks of pause.
      if (tick % 4 >= 2) return;
      setPct((p) => Math.min(MAX_ESTIMATE, p + Math.max(1, Math.round((MAX_ESTIMATE - p) * 0.12))));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [enabled]);
  return pct;
}

/** Full-screen overlay with equalizer-style animated bars in the Dorm-Master brand colors. */
export function EqualizerLoader({ label = "Allocating students…", sublabel = "Please keep this page open", progress }: EqualizerLoaderProps) {
  const estimated = useEstimatedProgress(progress === undefined);
  const pct = Math.round(Math.min(100, Math.max(0, progress ?? estimated)));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-neutral/80 backdrop-blur-sm"
    >
      <div className="flex flex-col items-center gap-5">
        <div className="flex items-center gap-2 h-20">
          {BARS.map((b, i) => (
            <span
              key={i}
              className="equalizer-bar block w-3.5 h-full rounded-full"
              style={{ backgroundColor: b.color, animationDelay: b.delay }}
            />
          ))}
        </div>
        <div className="w-56">
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xs text-neutral-text/60">Progress</span>
            <span className="text-sm font-semibold text-primary tabular-nums">{pct}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-1.5 w-full rounded-full bg-primary/10 overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-primary">{label}</p>
          {sublabel && <p className="text-xs text-neutral-text/60 mt-0.5">{sublabel}</p>}
        </div>
      </div>
    </div>
  );
}
