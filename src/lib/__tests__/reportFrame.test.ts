import ExcelJS from "exceljs";
import {
  buildReportHeaderMetadata,
  escapeExcelHeaderFooterText,
  applyExcelReportHeader,
  applyExcelReportFooter,
} from "../report-frame";

describe("report-frame", () => {
  it("converts school name with .toUpperCase() in code and includes Powered by Dorm-Master footer", () => {
    const meta = buildReportHeaderMetadata({
      schoolName: "St. Jude & Mary High School",
      title: "Beds Per Dorm",
      generatedBy: "Principal",
      generatedAt: new Date("2026-06-15T10:00:00Z"),
    });

    expect(meta.schoolNameUpper).toBe("ST. JUDE & MARY HIGH SCHOOL");
    expect(meta.title).toBe("Beds Per Dorm");
    expect(meta.generatedBy).toBe("Principal");
    expect(meta.footerText).toBe("Powered by Dorm-Master");
  });

  it("escapes ampersands in Excel header/footer strings", () => {
    expect(escapeExcelHeaderFooterText("A & B ACADEMY")).toBe("A && B ACADEMY");
    expect(escapeExcelHeaderFooterText("NO AMPERSAND")).toBe("NO AMPERSAND");
  });

  it("builds merged centred bold title row, footer row, and escaped headerFooter in ExcelJS", () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Report");

    applyExcelReportHeader(ws, {
      schoolName: "Oak & Pine Academy",
      title: "Class Lists",
      generatedBy: "admin@oak.ac.ke",
      colCount: 6,
    });

    ws.addRow(["Col1", "Col2", "Col3", "Col4", "Col5", "Col6"]);
    applyExcelReportFooter(ws, 6);

    const row1 = ws.getRow(1);
    expect(row1.getCell(1).value).toBe("OAK & PINE ACADEMY");
    expect(row1.font?.bold).toBe(true);
    expect(row1.font?.size).toBe(14);
    expect(row1.getCell(1).alignment?.horizontal).toBe("center");
    expect(ws.model.merges).toContain("A1:F1");

    expect(ws.headerFooter.oddHeader).toBe("&C&BOAK && PINE ACADEMY");
    expect(ws.headerFooter.oddFooter).toBe("&CPowered by Dorm-Master");

    const lastRow = ws.lastRow!;
    expect(lastRow.getCell(1).value).toBe("Powered by Dorm-Master");
    expect(lastRow.getCell(1).alignment?.horizontal).toBe("center");
  });
});
