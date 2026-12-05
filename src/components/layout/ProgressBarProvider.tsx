"use client";

import { AppProgressBar as NProgress } from "next-nprogress-bar";

/**
 * Wraps the Next.js App Router with a NProgress-style top loading bar.
 * Color matches the accent token (#fca311).
 */
export function ProgressBarProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <NProgress
        height="3px"
        color="#fca311"
        options={{ showSpinner: false }}
        shallowRouting
      />
    </>
  );
}
