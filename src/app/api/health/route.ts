/**
 * GET /api/health
 *
 * Public liveness check — no session, no tenant context, no database call.
 * Returns the platform product name, the Vercel git commit SHA (if set),
 * the Vercel environment (if set), and the current UTC timestamp.
 *
 * Used by reviewers and monitoring to verify the deployed commit.
 * Allowed through middleware without a session.
 */

import { NextResponse } from "next/server";
import { brandConfig } from "@/config/brand";
import pkg from "../../../../package.json";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      app: brandConfig.productName,
      version: pkg.version,
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
      environment: process.env.VERCEL_ENV ?? "development",
      time: new Date().toISOString(),
    },
    { status: 200 }
  );
}
