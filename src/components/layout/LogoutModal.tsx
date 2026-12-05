"use client";

import { useState, useEffect } from "react";

interface LogoutModalProps {
  onCancel: () => void;
}

export function LogoutModal({ onCancel }: LogoutModalProps) {
  const [loggingOut, setLoggingOut] = useState(false);

  // Close on Escape key
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  async function handleConfirm() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-primary/60 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="bg-neutral border border-primary/20 rounded-sm shadow-lg w-full max-w-sm mx-4 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-bold text-primary mb-2">Log out?</h2>
        <p className="text-sm text-neutral-text/70 mb-6">
          Are you sure you want to log out of the system?
        </p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={onCancel}
            disabled={loggingOut}
            className="text-sm border border-primary/20 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={loggingOut}
            className="text-sm bg-primary text-neutral font-semibold px-4 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {loggingOut && (
              <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
            {loggingOut ? "Logging out…" : "Confirm Logout"}
          </button>
        </div>
      </div>
    </div>
  );
}
