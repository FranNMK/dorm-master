"use client";

/**
 * /dashboard/allocation/special
 *
 * Special Bed Assignment screen (FR-15).
 *
 * Lists students with requiresSingleBed = true who have no open allocation
 * for the current year. Shows an "Assign Bed" action per student that opens
 * an inline form with vacant single beds first, then lower beds (never upper).
 *
 * Admin users see the specialNeedNote. Dorm Masters see only the flag.
 */

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { EmptyState, LoadingCards } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";

// ── Types ──────────────────────────────────────────────────────────────────

interface SpecialStudent {
  stAdmNo: string;
  stName: string;
  cClass: string;
  stream: string;
  requiresSingleBed: boolean;
  specialNeedNote?: string | null;
  bedsAssignments: Array<{ bed: { bedNo: string; dormCode: string } }>;
}

interface Dorm { dormCode: string; dName: string }
interface AcademicYear { yearId: number; label: string; isCurrent: boolean }
interface SingleBed { bedNo: string; dormCode: string; bedCategory: string; dorm: { dName: string }; cube: { location: string } }

// ── Assign Form ────────────────────────────────────────────────────────────

function SpecialAssignForm({
  student,
  yearId,
  onSuccess,
  onCancel,
}: {
  student: SpecialStudent;
  yearId: number;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [dormFilter, setDormFilter] = useState("");
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [beds, setBeds] = useState<SingleBed[]>([]);
  const [bedNo, setBedNo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/dorms?limit=200").then((r) => r.json()).then((d) => setDorms(d.dorms ?? d)).catch(() => {});
  }, []);

  useEffect(() => {
    // Single beds first, then lower beds; upper beds are never offered.
    const fetchCategory = (category: string): Promise<SingleBed[]> => {
      const params = new URLSearchParams({ occupied: "false", status: "ok", category, limit: "200" });
      if (dormFilter) params.set("dormCode", dormFilter);
      return fetch(`/api/beds?${params}`).then((r) => r.json()).then((d) => d.beds ?? []);
    };
    Promise.all([fetchCategory("single"), fetchCategory("lower_odd")])
      .then(([single, lower]) => setBeds([...single, ...lower]))
      .catch(() => {});
    setBedNo("");
  }, [dormFilter]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bedNo) { setError("Please select a bed."); return; }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/allocation/special", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stAdmNo: student.stAdmNo, bedNo, yearId }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error"); return; }
      onSuccess();
    } catch { setError("Network error"); } finally { setSaving(false); }
  }

  const fieldCls = "w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <form onSubmit={handleSubmit} className="space-y-3 pt-2">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-neutral-text mb-1">Filter by Dorm</label>
          <select value={dormFilter} onChange={(e) => setDormFilter(e.target.value)} className={fieldCls}>
            <option value="">All Dorms</option>
            {dorms.map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-text mb-1">Vacant Bed (single first, then lower) <span className="text-accent">*</span></label>
          <select value={bedNo} onChange={(e) => setBedNo(e.target.value)} className={fieldCls}>
            <option value="">{beds.length === 0 ? "No vacant single or lower beds" : "Select bed…"}</option>
            {beds.map((b) => <option key={b.bedNo} value={b.bedNo}>{b.bedNo} — {b.dorm.dName} ({b.cube.location}){b.bedCategory === "single" ? " · single" : " · lower"}</option>)}
          </select>
          {beds.length === 0 && <p className="text-xs text-amber-600 mt-1">No vacant single or lower beds found. Add beds first.</p>}
        </div>
      </div>

      <div className="flex gap-3">
        <button type="submit" disabled={saving || !bedNo}
          className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Assigning…" : "Assign Bed"}
        </button>
        <button type="button" onClick={onCancel}
          className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────

export default function SpecialAllocationPage() {
  const [students, setStudents] = useState<SpecialStudent[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [filterYear, setFilterYear] = useState<number | "">("");
  const [loading, setLoading] = useState(true);
  const [activeAssign, setActiveAssign] = useState<string | null>(null); // stAdmNo
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const LIMIT = 50;

  // Load reference data
  useEffect(() => {
    fetch("/api/academic-years")
      .then((r) => r.json())
      .then((y) => {
        const yearList: AcademicYear[] = Array.isArray(y) ? y : [];
        setYears(yearList);
        const current = yearList.find((yr) => yr.isCurrent);
        if (current) setFilterYear(current.yearId);
      }).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      requiresSingleBed: "true",
      status: "active",
      page: String(page),
      limit: String(LIMIT),
    });
    if (filterYear) params.set("yearId", String(filterYear));
    // No server-side dorm filter for students (they aren't yet assigned a dorm)
    // We filter unassigned ones client-side: show only those without an open allocation
    const res = await fetch(`/api/students?${params}`);
    const data = await res.json();
    const all: SpecialStudent[] = data.students ?? [];
    // Keep only students without an open allocation this year
    const unassigned = all.filter((s) => s.bedsAssignments.length === 0);
    setStudents(unassigned);
    setTotal(unassigned.length);
    setLoading(false);
  }, [filterYear, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-5xl mx-auto">
      {/* Breadcrumb */}
      <nav className="text-xs text-neutral-text/50 mb-4">
        <Link href="/dashboard/allocation" className="hover:text-accent transition-colors">Bed Allocation</Link>
        {" / "}
        <span>Special Bed Assignment</span>
      </nav>

      <h1 className="text-xl font-bold text-primary mb-1">Special Bed Assignment</h1>
      <p className="text-xs text-neutral-text/50 mb-6">
        Students flagged as &ldquo;Requires Single Bed&rdquo; can be assigned a single bed (preferred) or a lower bed, never an upper bed. These students are excluded from bulk allocation.
      </p>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-5">
        <select value={filterYear} onChange={(e) => setFilterYear(Number(e.target.value) || "")}
          className="border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <option value="">All Years</option>
          {years.map((y) => <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>)}
        </select>
        <span className="self-center text-xs text-neutral-text/50 ml-auto">
          {loading ? "Loading…" : `${total} unassigned special-needs student${total !== 1 ? "s" : ""}`}
        </span>
      </div>

      <Pagination page={page} totalPages={Math.ceil(total / LIMIT)} total={total} limit={LIMIT}
        onPage={(p) => { setPage(p); window.scrollTo(0, 0); }} />

      {/* ── Desktop table ── */}
      <div className="hidden md:block border border-primary/15 rounded-sm overflow-hidden mb-4">
        <table className="w-full text-sm">
          <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-2.5">Student</th>
              <th className="text-left px-4 py-2.5">Adm No.</th>
              <th className="text-left px-4 py-2.5">Class</th>
              <th className="text-left px-4 py-2.5">Note</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-t border-primary/10 animate-pulse">
                  {Array.from({ length: 5 }).map((__, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-3 bg-primary/10 rounded-sm" />
                    </td>
                  ))}
                </tr>
              ))
            ) : students.length === 0 ? (
              <tr><td colSpan={5}>
                <EmptyState icon="🛏️" title="No unassigned special-needs students"
                  description="All students flagged as RequiresSingleBed already have an active allocation, or none exist yet." />
              </td></tr>
            ) : (
              students.map((s) => (
                <>
                  <tr key={s.stAdmNo} className="border-t border-primary/10 hover:bg-primary/5 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-primary">{s.stName}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{s.stAdmNo}</td>
                    <td className="px-4 py-2.5">{s.cClass} {s.stream}</td>
                    <td className="px-4 py-2.5 text-xs text-neutral-text/60 max-w-xs truncate">
                      {s.specialNeedNote
                        ? s.specialNeedNote
                        : <span className="text-neutral-text/30 italic">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => setActiveAssign(activeAssign === s.stAdmNo ? null : s.stAdmNo)}
                        className="text-xs bg-accent text-primary font-semibold px-3 py-1.5 rounded-sm hover:bg-accent/90 transition-colors">
                        Assign Bed
                      </button>
                    </td>
                  </tr>
                  {activeAssign === s.stAdmNo && filterYear && (
                    <tr key={`${s.stAdmNo}-form`} className="border-t border-accent/20 bg-primary/5">
                      <td colSpan={5} className="px-4 py-4">
                        <SpecialAssignForm
                          student={s}
                          yearId={Number(filterYear)}
                          onSuccess={() => { setActiveAssign(null); load(); }}
                          onCancel={() => setActiveAssign(null)}
                        />
                      </td>
                    </tr>
                  )}
                </>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ── Mobile cards ── */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <LoadingCards count={4} />
        ) : students.length === 0 ? (
          <EmptyState icon="🛏️" title="No unassigned special-needs students"
            description="All students flagged as RequiresSingleBed already have an active allocation, or none exist yet." />
        ) : (
          students.map((s) => (
            <div key={s.stAdmNo} className="border border-primary/15 rounded-sm p-4">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <p className="font-semibold text-primary text-sm">{s.stName}</p>
                  <p className="font-mono text-xs text-neutral-text/50">{s.stAdmNo}</p>
                </div>
                <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-sm font-medium">Single Bed</span>
              </div>
              <p className="text-xs text-neutral-text/60 mb-2">{s.cClass} {s.stream}</p>
              {s.specialNeedNote && (
                <p className="text-xs text-neutral-text/50 italic mb-2">{s.specialNeedNote}</p>
              )}
              {activeAssign === s.stAdmNo && filterYear ? (
                <SpecialAssignForm
                  student={s}
                  yearId={Number(filterYear)}
                  onSuccess={() => { setActiveAssign(null); load(); }}
                  onCancel={() => setActiveAssign(null)}
                />
              ) : (
                <button
                  onClick={() => setActiveAssign(s.stAdmNo)}
                  className="text-xs bg-accent text-primary font-semibold px-3 py-1.5 rounded-sm hover:bg-accent/90 transition-colors">
                  Assign Bed
                </button>
              )}
            </div>
          ))
        )}
      </div>

      <Pagination page={page} totalPages={Math.ceil(total / LIMIT)} total={total} limit={LIMIT}
        onPage={(p) => { setPage(p); window.scrollTo(0, 0); }} />
    </div>
  );
}
