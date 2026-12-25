"use client";

import { useEffect } from "react";

export interface ConfirmModalProps {
  title: string;
  /** Custom content rendered under the message (e.g. a table with dropdowns). */
  children?: React.ReactNode;
  /** Wider dialog for table content. */
  wide?: boolean;
  /** Disables the confirm button without showing the busy spinner. */
  confirmDisabled?: boolean;
  /** Main message, e.g. "Un-assign 12 students? This will free their beds." */
  message: string;
  /** Optional list (e.g. student names). Only the first `maxVisible` are shown, then "+N more". */
  items?: string[];
  maxVisible?: number;
  confirmLabel: string;
  /** Label shown on the confirm button while `busy`. */
  busyLabel?: string;
  /** Red confirm button for destructive actions. */
  destructive?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Reusable confirm dialog, styled like LogoutModal. Escape / backdrop click cancels. */
export function ConfirmModal({
  title,
  children,
  wide = false,
  confirmDisabled = false,
  message,
  items,
  maxVisible = 8,
  confirmLabel,
  busyLabel = "Working…",
  destructive = false,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel, busy]);

  const visible = items?.slice(0, maxVisible) ?? [];
  const extra = (items?.length ?? 0) - visible.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-primary/60 backdrop-blur-sm"
      onClick={() => { if (!busy) onCancel(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`bg-neutral border border-primary/20 rounded-sm shadow-lg w-full ${wide ? "max-w-3xl" : "max-w-md"} mx-4 p-6 max-h-[90vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-bold text-primary mb-2">{title}</h2>
        <p className="text-sm text-neutral-text/70 mb-4">{message}</p>

        {children}

        {visible.length > 0 && (
          <ul className="text-sm border border-primary/15 rounded-sm divide-y divide-primary/10 mb-4 max-h-56 overflow-y-auto">
            {visible.map((name, i) => (
              <li key={`${name}-${i}`} className="px-3 py-1.5">{name}</li>
            ))}
            {extra > 0 && (
              <li className="px-3 py-1.5 text-neutral-text/50 italic">+{extra} more</li>
            )}
          </ul>
        )}

        {error && (
          <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm mb-4">{error}</div>
        )}

        <div className="flex gap-3 justify-end">
          <button
            onClick={onCancel}
            disabled={busy}
            className="text-sm border border-primary/20 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            className={`text-sm font-semibold px-4 py-2 rounded-sm transition-colors disabled:opacity-50 flex items-center gap-2 ${
              destructive ? "bg-red-600 text-white hover:bg-red-700" : "bg-primary text-neutral hover:bg-primary/90"
            }`}
          >
            {busy && (
              <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
