"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ReportShell } from "@/components/reports/ReportShell";
import { EmptyState, LoadingRows, LoadingCards } from "@/components/ui/EmptyState";

interface Row {
  id: number;
  isActive: boolean;
  student: { stAdmNo: string; stName: string; cClass: string; stream: string };
  group: {
    groupName: string;
    area: { name: string };
    supervisor: { stAdmNo: string; stName: string };
  };
  academicYear: { label: string };
}
interface Area { id: number; name: string }
interface Year { yearId: number; label: string; isCurrent: boolean }

function DormCleanersInner() {
  const sp = useSearchParams();
  const yearId = sp.get("yearId") ?? "";
  const areaId = sp.get("areaId") ?? "";   // URL param is "areaId", not "dormCode"

  const [rows, setRows] = useState<Row[]>([]);
  const [years, setYears] = useState<Year[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/academic-years").then((r) => r.json()),
      fetch("/api/cleaning-areas").then((r) => r.json()),
    ])
      .then(([y, a]) => { setYears(y); setAreas(Array.isArray(a) ? a : []); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (yearId) params.set("yearId", yearId);
    if (areaId) params.set("areaId", areaId);
    fetch(`/api/reports/dorm-cleaners?${params}`)
      .then((r) => r.json())
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [yearId, areaId]);

  return (
    <ReportShell
      title="Cleaners"
      description="Current active cleaning duty assignments grouped by area and group"
      slug="dorm-cleaners"
      yearId={yearId}
      dormCode={areaId}
      dormParamName="areaId"
      dormAllLabel="All Areas"
      years={years.map((y) => ({ value: String(y.yearId), label: y.label }))}
      dorms={areas.map((a) => ({ value: String(a.id), label: a.name }))}
      showYearFilter
      showDormFilter
      showClassFilter={false}
      rowCount={rows.length}
      loading={loading}
    >
      {/* Desktop table */}
      <div className="hidden md:block print:block border border-primary/15 rounded-sm overflow-hidden print-table">
        <table className="w-full text-sm">
          <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-2.5">Area</th>
              <th className="text-left px-4 py-2.5">Group</th>
              <th className="text-left px-4 py-2.5">Supervisor</th>
              <th className="text-left px-4 py-2.5">Adm No.</th>
              <th className="text-left px-4 py-2.5">Student Name</th>
              <th className="text-left px-4 py-2.5">Class</th>
              <th className="text-left px-4 py-2.5">Year</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <LoadingRows cols={7} rows={6} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={7}>
                <EmptyState icon="🧹" title="No cleaners found" description="Try adjusting your filters." />
              </td></tr>
            ) : (() => {
              // Group rows by area name
              const groupCounts = rows.reduce<Record<string, number>>((acc, r) => {
                acc[r.group.area.name] = (acc[r.group.area.name] ?? 0) + 1;
                return acc;
              }, {});
              let lastArea = "";
              return rows.flatMap((r) => {
                const isNewArea = r.group.area.name !== lastArea;
                lastArea = r.group.area.name;
                return [
                  isNewArea && (
                    <tr key={`group-${r.group.area.name}`} className="print-group-header bg-primary/10 border-t-2 border-primary/30">
                      <td colSpan={7} className="px-4 py-1.5 text-xs font-bold text-primary uppercase tracking-wider">
                        {r.group.area.name}
                        <span className="ml-2 font-normal normal-case text-primary/60">
                          — {groupCounts[r.group.area.name]} {groupCounts[r.group.area.name] !== 1 ? "cleaners" : "cleaner"}
                        </span>
                      </td>
                    </tr>
                  ),
                  <tr key={r.id} className="border-t border-primary/10 hover:bg-primary/5 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-primary">{r.group.area.name}</td>
                    <td className="px-4 py-2.5">
                      <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-sm font-medium">
                        {r.group.groupName}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-neutral-text/60 text-xs">{r.group.supervisor.stName}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{r.student.stAdmNo}</td>
                    <td className="px-4 py-2.5">{r.student.stName}</td>
                    <td className="px-4 py-2.5">{r.student.cClass} {r.student.stream}</td>
                    <td className="px-4 py-2.5 text-neutral-text/60 text-xs">{r.academicYear.label}</td>
                  </tr>,
                ].filter(Boolean);
              });
            })()}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden space-y-3 no-print">
        {loading ? <LoadingCards count={4} /> : rows.length === 0 ? (
          <EmptyState icon="🧹" title="No cleaners found" description="Try adjusting your filters." />
        ) : rows.map((r) => (
          <div key={r.id} className="border border-primary/15 rounded-sm p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="font-semibold text-primary text-sm">{r.student.stName}</p>
              <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-sm font-medium">
                {r.group.groupName}
              </span>
            </div>
            <p className="font-mono text-xs text-neutral-text/50 mb-2">{r.student.stAdmNo}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-neutral-text/70">
              <span><span className="text-neutral-text/40">Area:</span> {r.group.area.name}</span>
              <span><span className="text-neutral-text/40">Supervisor:</span> {r.group.supervisor.stName}</span>
              <span><span className="text-neutral-text/40">Class:</span> {r.student.cClass} {r.student.stream}</span>
              <span><span className="text-neutral-text/40">Year:</span> {r.academicYear.label}</span>
            </div>
          </div>
        ))}
      </div>
    </ReportShell>
  );
}

export default function DormCleanersPage() {
  return <Suspense><DormCleanersInner /></Suspense>;
}
