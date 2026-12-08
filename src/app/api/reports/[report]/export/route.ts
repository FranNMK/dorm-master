/**
 * GET /api/reports/[report]/export
 *
 * Streams an .xlsx file for the given report.
 * Uses exceljs (server-side only — never imported in client components).
 * Columns and data match the on-screen report tables exactly.
 */
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { tenantDb, TenantDbClient } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { getCurrentSchool } from "@/lib/school";
import { brandConfig } from "@/config/brand";
import {
  applyExcelReportHeader,
  applyExcelReportFooter,
} from "@/lib/report-frame";
import { UserRole } from "@prisma/client";
// import { brandConfig } from "@/config/brand";
import { getSchoolConfig } from "@/config/school";

interface Params { params: { report: string } }

async function buildWorkbook(
  db: TenantDbClient,
  schoolName: string,
  generatedBy: string,
  report: string,
  sp: URLSearchParams,
  scope: string[] | null
): Promise<ExcelJS.Workbook | null> {
  const school = getSchoolConfig();
  const wb = new ExcelJS.Workbook();
  wb.creator = brandConfig.name;
  wb.created = new Date();

  const yearId = sp.get("yearId") ? Number(sp.get("yearId")) : undefined;
  const dormCode = sp.get("dormCode") || undefined;
  const cClass = sp.get("class") || undefined;

  const scopedBedFilter = dormCode
    ? { dormCode }
    : scope !== null
    ? { dormCode: { in: scope } }
    : undefined;

  // Helper: style header rows
  function styleHeader(ws: ExcelJS.Worksheet, row: ExcelJS.Row) {
    row.font = { bold: true, color: { argb: "FFFDFDFC" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF14213D" } };
    row.height = 18;
    row.eachCell((cell) => { cell.alignment = { vertical: "middle" }; });
  }

  // Helper: add school/title/date meta rows + print header/footer
  function addMeta(ws: ExcelJS.Worksheet, title: string, colCount: number) {
    applyExcelReportHeader(ws, {
      schoolName,
      title,
      generatedBy,
      colCount,
    });
  }

  switch (report) {
    case "beds-per-class": {
      const rows = await db.bedsAssignment.findMany({
        where: { endDate: null, ...(yearId && { yearId }), ...(cClass && { student: { cClass } }), ...(scopedBedFilter && { bed: scopedBedFilter }) },
        include: {
          student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
          bed: { select: { bedNo: true, dormCode: true, dorm: { select: { dName: true } } } },
          academicYear: { select: { label: true } },
        },
        orderBy: [{ student: { cClass: "asc" } }, { student: { stream: "asc" } }, { student: { stName: "asc" } }],
      });
      const ws = wb.addWorksheet("Beds Per Class");
      addMeta(ws, "Beds Allocation Per Class", 6);
      const hdr = ws.addRow(["Adm No.", "Student Name", "Class", "Stream", "Dorm", "Bed No."]);
      styleHeader(ws, hdr);
      rows.forEach((r) => ws.addRow([r.student.stAdmNo, r.student.stName, r.student.cClass, r.student.stream, r.bed.dorm.dName, r.bed.bedNo]));
      [10, 25, 8, 8, 22, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      applyExcelReportFooter(ws, 6);
      break;
    }
    case "beds-per-dorm": {
      const rows = await db.bedsAssignment.findMany({
        where: { endDate: null, ...(yearId && { yearId }), ...(scopedBedFilter && { bed: scopedBedFilter }), ...(cClass && { student: { cClass } }) },
        include: {
          student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
          bed: { select: { bedNo: true, dormCode: true, dorm: { select: { dName: true } }, cube: { select: { location: true } } } },
          academicYear: { select: { label: true } },
        },
        orderBy: [{ bed: { dormCode: "asc" } }, { bed: { bedNo: "asc" } }],
      });
      const ws = wb.addWorksheet("Beds Per Dorm");
      addMeta(ws, "Beds Allocation Per Dorm", 7);
      const hdr = ws.addRow(["Dorm", "Bed No.", "Cube/Location", "Adm No.", "Student Name", "Class", "Stream"]);
      styleHeader(ws, hdr);
      rows.forEach((r) => ws.addRow([r.bed.dorm.dName, r.bed.bedNo, r.bed.cube.location, r.student.stAdmNo, r.student.stName, r.student.cClass, r.student.stream]));
      [22, 10, 18, 10, 25, 8, 8].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      applyExcelReportFooter(ws, 7);
      break;
    }
    case "unoccupied-beds": {
      const rows = await db.bed.findMany({
        where: { isOccupied: false, ...scopedBedFilter },
        include: { dorm: { select: { dName: true } }, cube: { select: { location: true } } },
        orderBy: [{ dormCode: "asc" }, { bedNo: "asc" }],
      });
      const ws = wb.addWorksheet("Unoccupied Beds");
      addMeta(ws, "Unoccupied Beds", 4);
      const hdr = ws.addRow(["Dorm", "Cube/Location", "Bed No.", "Status"]);
      styleHeader(ws, hdr);
      rows.forEach((r) => ws.addRow([r.dorm.dName, r.cube.location, r.bedNo, r.bedStatus]));
      [22, 18, 10, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      applyExcelReportFooter(ws, 4);
      break;
    }
    case "beds-for-repair": {
      const rows = await db.bed.findMany({
        where: { bedStatus: "needs_repair", ...scopedBedFilter },
        include: { dorm: { select: { dName: true } }, cube: { select: { location: true } } },
        orderBy: [{ dormCode: "asc" }, { bedNo: "asc" }],
      });
      const ws = wb.addWorksheet("Beds For Repair");
      addMeta(ws, "Beds Requiring Repair", 4);
      const hdr = ws.addRow(["Dorm", "Cube/Location", "Bed No.", "Occupied"]);
      styleHeader(ws, hdr);
      rows.forEach((r) => ws.addRow([r.dorm.dName, r.cube.location, r.bedNo, r.isOccupied ? "Yes" : "No"]));
      [22, 18, 10, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      applyExcelReportFooter(ws, 4);
      break;
    }
    case "dorm-secretaries": {
      const rows = await db.dormSecretary.findMany({
        where: { isActive: true, ...scopedBedFilter, ...(yearId && { yearId }) },
        include: {
          student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
          dorm: { select: { dName: true } },
          academicYear: { select: { label: true } },
        },
        orderBy: [{ dormCode: "asc" }, { role: "asc" }],
      });
      const ws = wb.addWorksheet("Dorm Secretaries");
      addMeta(ws, "Dorm Secretaries", 6);
      const hdr = ws.addRow(["Dorm", "Role", "Adm No.", "Student Name", "Class", "Year"]);
      styleHeader(ws, hdr);
      rows.forEach((r) => ws.addRow([r.dorm.dName, r.role.replace("_", " "), r.student.stAdmNo, r.student.stName, `${r.student.cClass} ${r.student.stream}`, r.academicYear.label]));
      [22, 20, 10, 25, 10, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      applyExcelReportFooter(ws, 6);
      break;
    }
    case "dorm-cleaners": {
      const areaIdParam = sp.get("areaId") ? Number(sp.get("areaId")) : undefined;
      const rows = await db.cleanerAssignment.findMany({
        where: {
          isActive: true,
          ...(yearId && { yearId }),
          ...(areaIdParam && { group: { areaId: areaIdParam } }),
        },
        include: {
          student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
          group: {
            include: {
              area: { select: { name: true } },
              supervisor: { select: { stName: true } },
            },
          },
          academicYear: { select: { label: true } },
        },
        orderBy: [{ group: { area: { name: "asc" } } }, { group: { groupName: "asc" } }, { student: { stName: "asc" } }],
      });
      const ws = wb.addWorksheet("Dorm Cleaners");
      addMeta(ws, "Dorm Cleaners", 7);
      const hdr = ws.addRow(["Area", "Group", "Supervisor", "Adm No.", "Student Name", "Class", "Year"]);
      styleHeader(ws, hdr);
      rows.forEach((r) => ws.addRow([r.group.area.name, r.group.groupName, r.group.supervisor.stName, r.student.stAdmNo, r.student.stName, `${r.student.cClass} ${r.student.stream}`, r.academicYear.label]));
      [22, 16, 22, 10, 25, 10, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      applyExcelReportFooter(ws, 7);
      break;
    }
    case "class-lists": {
      const rows = await db.student.findMany({
        where: {
          status: "active",
          ...(cClass && { cClass }),
          ...(yearId && { yearId }),
          ...(scope !== null && {
            OR: [
              { bedsAssignments: { none: { endDate: null } } },
              { bedsAssignments: { some: { endDate: null, bed: { dormCode: { in: scope } } } } },
            ],
          }),
        },
        select: {
          stAdmNo: true,
          stName: true,
          cClass: true,
          stream: true,
          year: { select: { label: true } },
          bedsAssignments: { where: { endDate: null }, select: { bed: { select: { bedNo: true, dormCode: true, dorm: { select: { dName: true } } } } }, take: 1 },
        },
        orderBy: [{ cClass: "asc" }, { stream: "asc" }, { stName: "asc" }],
      });
      const ws = wb.addWorksheet("Class Lists");
      addMeta(ws, "Student Class Lists", 6);
      const hdr = ws.addRow(["Adm No.", "Student Name", "Class", "Stream", "Dorm", "Bed"]);
      styleHeader(ws, hdr);
      rows.forEach((r) => {
        const bed = r.bedsAssignments[0]?.bed;
        ws.addRow([r.stAdmNo, r.stName, r.cClass, r.stream, bed?.dorm.dName ?? "—", bed?.bedNo ?? "—"]);
      });
      [10, 25, 8, 8, 22, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
      applyExcelReportFooter(ws, 6);
      break;
    }
    default:
      return null;
  }

  for (const ws of wb.worksheets) {
    ws.headerFooter.oddFooter = `&C${brandConfig.poweredBy}`;
    ws.addRow([]);
    const footerRow = ws.addRow([brandConfig.poweredBy]);
    footerRow.font = { italic: true, size: 9, color: { argb: "FF888888" } };
  }

  return wb;
}

export async function GET(request: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const dormCode = request.nextUrl.searchParams.get("dormCode") || undefined;
  const scope = ctx.dormScope;
  if (scope !== null && dormCode && !scope.includes(dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const db = tenantDb(ctx.schoolId);
  const school = await getCurrentSchool(ctx.schoolId);
  const schoolName = school?.name ?? brandConfig.name;
  const schoolSlug = school?.slug ?? "dorm-master";
  const generatedBy = ctx.name || ctx.email;

  const wb = await buildWorkbook(
    db,
    schoolName,
    generatedBy,
    params.report,
    request.nextUrl.searchParams,
    scope
  );
  if (!wb) {
    return NextResponse.json({ error: `Unknown report: ${params.report}` }, { status: 404 });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const filename = `${schoolSlug}-${params.report}-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(buffer as ArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
