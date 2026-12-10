/**
 * GET /api/super-admin/schools/[id]/export — export active students as CSV
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler } from "@/lib/api-handler";

type RouteContext = { params: Promise<{ id: string }> };

export const GET = withErrorHandler(async (request: NextRequest, context: RouteContext) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const { id: idParam } = await context.params;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid school id" }, { status: 400 });
  }

  const existing = await unsafeDb.school.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return NextResponse.json({ error: "School not found" }, { status: 404 });
  }

  const students = await unsafeDb.student.findMany({
    where: { schoolId: id, status: "active" },
    select: {
      stAdmNo: true,
      stName: true,
      cClass: true,
      stream: true,
      assessmentNo: true,
      status: true,
    },
    orderBy: [{ cClass: "asc" }, { stAdmNo: "asc" }],
  });

  const header = "stAdmNo,stName,cClass,stream,assessmentNo,status";
  const rows = students.map((s) => {
    const escape = (v: string | null | undefined) => {
      const str = v ?? "";
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    return [
      escape(s.stAdmNo),
      escape(s.stName),
      escape(s.cClass),
      escape(s.stream),
      escape(s.assessmentNo),
      escape(s.status),
    ].join(",");
  });

  const csv = [header, ...rows].join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="school-${id}-students.csv"`,
    },
  });
});
