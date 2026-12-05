/**
 * PATCH /api/cleaning-areas/[id]  — edit name/description or toggle isActive
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

interface Params { params: { id: string } }

export async function PATCH(request: NextRequest, { params }: Params) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const record = await prisma.cleaningArea.findUnique({ where: { id: Number(params.id) } });
  if (!record) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json();
  const { name, description, isActive } = body;

  // Name uniqueness check only if name is being changed
  if (name?.trim() && name.trim() !== record.name) {
    const dup = await prisma.cleaningArea.findUnique({ where: { name: name.trim() } });
    if (dup) {
      return NextResponse.json(
        { error: "A cleaning area with this name already exists." },
        { status: 409 },
      );
    }
  }

  const updated = await prisma.cleaningArea.update({
    where: { id: Number(params.id) },
    data: {
      ...(name?.trim() && { name: name.trim() }),
      ...(description !== undefined && { description: description?.trim() || null }),
      ...(isActive !== undefined && { isActive }),
    },
  });

  logger.info("cleaning_area_updated", { id: updated.id, name: updated.name, isActive: updated.isActive });
  return NextResponse.json(updated);
}
