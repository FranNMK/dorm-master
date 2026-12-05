/**
 * POST /api/cleaning-areas/bulk-create
 *
 * Creates multiple CleaningAreas in one request.
 * Skips any name that already exists (upsert-style, non-destructive).
 *
 * Body: { names: string[] }
 * Returns: { created: CleaningArea[], skipped: string[] }
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

export async function POST(request: NextRequest) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const body = await request.json();
  const { names } = body as { names?: unknown };

  if (!Array.isArray(names) || names.length === 0) {
    return NextResponse.json({ error: "names array is required and must not be empty" }, { status: 400 });
  }

  const trimmed: string[] = names
    .map((n) => (typeof n === "string" ? n.trim() : ""))
    .filter(Boolean);

  if (trimmed.length === 0) {
    return NextResponse.json({ error: "No valid names provided" }, { status: 400 });
  }

  // Fetch existing names in one query
  const existing = await prisma.cleaningArea.findMany({
    where: { name: { in: trimmed } },
    select: { name: true },
  });
  const existingNames = new Set(existing.map((e) => e.name));

  const toCreate = trimmed.filter((n) => !existingNames.has(n));
  const skipped = trimmed.filter((n) => existingNames.has(n));

  let created: { id: number; name: string; description: string | null; isActive: boolean }[] = [];

  if (toCreate.length > 0) {
    // createMany doesn't return records in MySQL; use individual creates in a transaction
    const records = await prisma.$transaction(
      toCreate.map((name) =>
        prisma.cleaningArea.create({
          data: { name },
          select: { id: true, name: true, description: true, isActive: true },
        }),
      ),
    );
    created = records;
  }

  logger.info("cleaning_areas_bulk_created", {
    created: created.map((c) => c.name),
    skipped,
  });

  return NextResponse.json({ created, skipped }, { status: 201 });
}
