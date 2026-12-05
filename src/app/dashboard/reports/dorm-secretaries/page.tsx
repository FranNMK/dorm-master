"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ReportShell } from "@/components/reports/ReportShell";
import { EmptyState, LoadingRows, LoadingCards } from "@/components/ui/EmptyState";

interface Row {
  id: number;
  role: string;
  isActive: boolean;
  student: { stAdmNo: string; stName: string; cClass: string; stream: string };
  dorm: { dName: string };
  academicYear: { label: string };
}
interface Dorm { dormCode: string; dName: string }
interface Year { yearId: number; label: string; isCurrent: boolean }

function formatRole(role: string) {
  return role === "secretary" ? "Secretary" : "Asst. Secretary";
}

function DormSecretariesInner() {
  const sp = useSearchParams();
  const yearId = sp.get("yearId") ?? "";
  const dormCode = sp.get("dormCode") ?? "";

  const [rows, setRows] = useState<Row[]>([]);
  const [years, setYears] = useState<Year[]>([]);
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/academic-years").then((r) => r.json()),
      fetch("/api/dorms").then((r) => r.json()),
    ]).then(([y, d]) => { setYears(y); setDorms(d.dorms ?? []); }).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (yearId) params.set("yearId", yearId);
    if (dormCode) params.set("dormCode", dormCode);
    fetch(`/api/reports/dorm-secretaries?${params}`)
      .then((r) => r.json())
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [yearId, dormCode]);

  return (
    <ReportShell
      title="Dorm Secretaries"
      description="Current active dorm secretaries and assistant secretaries"
      slug="dorm-secretaries"
      yearId={yearId}
      dormCode={dormCode}
      years={years.map((y) => ({ value: String(y.yearId), label: y.label }))}
      dorms={dorms.map((d) => ({ value: d.dormCode, label: d.dName }))}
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
              <th className="text-left px-4 py-2.5">Dorm</th>
              <th className="text-left px-4 py-2.5">Role</th>
              <th className="text-left px-4 py-2.5">Adm No.</th>
              <th className="text-left px-4 py-2.5">Student Name</th>
              <th className="text-left px-4 py-2.5">Class</th>
              <th className="text-left px-4 py-2.5">Year</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <LoadingRows cols={6} rows={6} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={6}>
                <EmptyState icon="📋" title="No secretaries found" description="Try adjusting your filters." />
              </td></tr>
            ) : (() => {
              const groupCounts = rows.reduce<Record<string, number>>((acc, r) => {
                acc[r.dorm.dName] = (acc[r.dorm.dName] ?? 0) + 1;
                return acc;
              }, {});
              let lastDorm = "";
              return rows.flatMap((r) => {
                const isNewGroup = r.dorm.dName !== lastDorm;
                lastDorm = r.dorm.dName;
                return [
                  isNewGroup && (
                    <tr key={`group-${r.dorm.dName}`} className="print-group-header bg-primary/10 border-t-2 border-primary/30">
                      <td colSpan={6} className="px-4 py-1.5 text-xs font-bold text-primary uppercase tracking-wider">
                        {r.dorm.dName}
                        <span className="ml-2 font-normal normal-case text-primary/60">
                          — {groupCounts[r.dorm.dName]} {groupCounts[r.dorm.dName] !== 1 ? "secretaries" : "secretary"}
                        </span>
                      </td>
                    </tr>
                  ),
                  <tr key={r.id} className="border-t border-primary/10 hover:bg-primary/5 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-primary">{r.dorm.dName}</td>
                    <td className="px-4 py-2.5">
                      <span className="text-xs px-2 py-0.5 rounded-sm bg-primary/10 text-primary font-medium">
                        {formatRole(r.role)}
                      </span>
                    </td>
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
          <EmptyState icon="📋" title="No secretaries found" description="Try adjusting your filters." />
        ) : rows.map((r) => (
          <div key={r.id} className="border border-primary/15 rounded-sm p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="font-semibold text-primary text-sm">{r.student.stName}</p>
              <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-sm">{formatRole(r.role)}</span>
            </div>
            <p className="font-mono text-xs text-neutral-text/50 mb-2">{r.student.stAdmNo}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-neutral-text/70">
              <span><span className="text-neutral-text/40">Dorm:</span> {r.dorm.dName}</span>
              <span><span className="text-neutral-text/40">Class:</span> {r.student.cClass} {r.student.stream}</span>
              <span><span className="text-neutral-text/40">Year:</span> {r.academicYear.label}</span>
            </div>
          </div>
        ))}
      </div>
    </ReportShell>
  );
}

export default function DormSecretariesPage() {
  return <Suspense><DormSecretariesInner /></Suspense>;
}
