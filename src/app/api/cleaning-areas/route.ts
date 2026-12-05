/**
 * GET  /api/cleaning-areas        — list all CleaningAreas
 * POST /api/cleaning-areas        — create a new CleaningArea
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

export async function GET(request: NextRequest) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const sp = request.nextUrl.searchParams;
  const showAll = sp.get("showAll") === "true";

  const data = await prisma.cleaningArea.findMany({
    where: showAll ? {} : { isActive: true },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const body = await request.json();
  const { name, description } = body;

  if (!name?.trim()) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const existing = await prisma.cleaningArea.findUnique({
    where: { name: name.trim() },
  });
  if (existing) {
    return NextResponse.json(
      { error: "A cleaning area with this name already exists." },
      { status: 409 },
    );
  }

  const record = await prisma.cleaningArea.create({
    data: { name: name.trim(), description: description?.trim() || null },
  });

  logger.info("cleaning_area_created", { id: record.id, name: record.name });
  return NextResponse.json(record, { status: 201 });
}
