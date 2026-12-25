"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { EmptyState, LoadingRows, LoadingCards } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { ConfirmModal } from "@/components/allocation/ConfirmModal";
import type { ReassignProposal } from "@/lib/reassign";

const CATEGORY_LABEL: Record<string, string> = {
  lower_odd: "Lower/Odd",
  upper_even: "Upper/Even",
  single: "Single",
};

// ── Types ──────────────────────────────────────────────────────────────────
interface Allocation {
  assignId: number;
  startDate: string;
  student: { stAdmNo: string; stName: string; cClass: string; stream: string };
  bed: { bedNo: string; dormCode: string; bedCategory: string; dorm: { dName: string }; cube: { location: string } };
  academicYear: { label: string };
}
interface Dorm { dormCode: string; dName: string }
interface AcademicYear { yearId: number; label: string; isCurrent: boolean }
interface Student { stAdmNo: string; stName: string; cClass: string; stream: string }
interface Bed { bedNo: string; dormCode: string; dorm: { dName: string }; cube: { location: string } }

const CLASS_OPTIONS = ["F3", "F4", "G10", "G11", "G12"];

// ── Assignment Form ────────────────────────────────────────────────────────
function AssignForm({
  years,
  onSuccess,
  onCancel,
  reAssignFor,
}: {
  years: AcademicYear[];
  onSuccess: () => void;
  onCancel: () => void;
  /** If set, this is a re-assign: we close this allocation first, then assign */
  reAssignFor?: Allocation;
}) {
  const [yearId, setYearId] = useState<number>(years.find((y) => y.isCurrent)?.yearId ?? (years[0]?.yearId ?? 0));
  const [studentSearch, setStudentSearch] = useState(reAssignFor?.student.stAdmNo ?? "");
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(reAssignFor?.student ?? null);
  const [dormCode, setDormCode] = useState(reAssignFor?.bed.dormCode ?? "");
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [beds, setBeds] = useState<Bed[]>([]);
  const [bedNo, setBedNo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load dorms once
  useEffect(() => {
    fetch("/api/dorms?limit=200").then((r) => r.json()).then((d) => setDorms(d.dorms ?? d)).catch(() => {});
  }, []);

  // Student search — debounced, shows unallocated active students only
  useEffect(() => {
    if (!studentSearch.trim() || selectedStudent) return;
    const t = setTimeout(() => {
      fetch(`/api/students?search=${encodeURIComponent(studentSearch)}&status=active&limit=10`)
        .then((r) => r.json())
        .then((d) => setStudents(d.students ?? []))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [studentSearch, selectedStudent]);

  // Load available beds when dorm changes
  useEffect(() => {
    if (!dormCode) { setBeds([]); setBedNo(""); return; }
    fetch(`/api/beds?dormCode=${dormCode}&occupied=false&status=ok`)
      .then((r) => r.json())
      .then(setBeds)
      .catch(() => {});
  }, [dormCode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent || !bedNo || !yearId) { setError("Student, bed, and year are required"); return; }
    setSaving(true);
    setError(null);

    try {
      // If re-assigning, close the old allocation first
      if (reAssignFor) {
        const unRes = await fetch(`/api/allocation/${reAssignFor.assignId}/unassign`, { method: "PATCH" });
        if (!unRes.ok) {
          const d = await unRes.json();
          setError(d.error ?? "Failed to release current bed");
          return;
        }
      }

      const res = await fetch("/api/allocation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stAdmNo: selectedStudent.stAdmNo, bedNo, yearId }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error"); return; }
      onSuccess();
    } catch { setError("Network error"); } finally { setSaving(false); }
  }

  const fieldCls = "w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}

      {/* Academic Year */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Academic Year <span className="text-accent">*</span></label>
        <select value={yearId} onChange={(e) => setYearId(Number(e.target.value))} className={fieldCls}>
          {years.map((y) => <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>)}
        </select>
      </div>

      {/* Student search / autocomplete */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Student <span className="text-accent">*</span></label>
        {selectedStudent ? (
          <div className="flex items-center justify-between border border-primary/20 rounded-sm px-3 py-2 bg-primary/5">
            <span className="text-sm">
              <span className="font-medium text-primary">{selectedStudent.stName}</span>
              <span className="text-neutral-text/50 ml-2 font-mono text-xs">{selectedStudent.stAdmNo}</span>
              <span className="ml-2 text-xs text-neutral-text/50">{selectedStudent.cClass} {selectedStudent.stream}</span>
            </span>
            {!reAssignFor && (
              <button type="button" onClick={() => { setSelectedStudent(null); setStudentSearch(""); }}
                className="text-xs text-neutral-text/50 hover:text-red-500 transition-colors ml-2">✕</button>
            )}
          </div>
        ) : (
          <div className="relative">
            <input value={studentSearch} onChange={(e) => { setStudentSearch(e.target.value); setSelectedStudent(null); }}
              placeholder="Search by name or admission no…"
              className={fieldCls} />
            {students.length > 0 && !selectedStudent && (
              <ul className="absolute z-20 left-0 right-0 top-full mt-0.5 border border-primary/15 bg-neutral rounded-sm shadow-none max-h-48 overflow-y-auto">
                {students.map((s) => (
                  <li key={s.stAdmNo}>
                    <button type="button"
                      onClick={() => { setSelectedStudent(s); setStudents([]); setStudentSearch(s.stName); }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-primary/5 transition-colors">
                      <span className="font-medium text-primary">{s.stName}</span>
                      <span className="text-xs text-neutral-text/50 ml-2">{s.stAdmNo} · {s.cClass} {s.stream}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Dorm → Bed cascade */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Dorm <span className="text-accent">*</span></label>
          <select value={dormCode} onChange={(e) => { setDormCode(e.target.value); setBedNo(""); }} className={fieldCls}>
            <option value="">Select dorm…</option>
            {dorms.map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Vacant Bed <span className="text-accent">*</span></label>
          <select value={bedNo} onChange={(e) => setBedNo(e.target.value)} disabled={!dormCode} className={`${fieldCls} ${!dormCode ? "opacity-40" : ""}`}>
            <option value="">{dormCode ? beds.length === 0 ? "No vacant beds" : "Select bed…" : "Select dorm first"}</option>
            {beds.map((b) => <option key={b.bedNo} value={b.bedNo}>{b.bedNo} — {b.cube.location}</option>)}
          </select>
          {dormCode && beds.length === 0 && <p className="text-xs text-amber-600 mt-1">All beds in this dorm are occupied or need repair.</p>}
        </div>
      </div>

      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving} className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Saving…" : reAssignFor ? "Re-assign Bed" : "Assign Bed"}
        </button>
        <button type="button" onClick={onCancel} className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">Cancel</button>
      </div>
    </form>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function AllocationPage() {
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterDorm, setFilterDorm] = useState("");
  const [filterClass, setFilterClass] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [panel, setPanel] = useState<{ mode: "assign" | "reassign"; allocation?: Allocation } | null>(null);
  const [unassigning, setUnassigning] = useState<number | null>(null);
  // Bulk selection: assignIds ticked on the CURRENT page only (reset on page/filter change)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState<"selected" | "all" | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Bulk re-assign: target dorm -> proposals (from the preview API) -> confirm
  const [reOpen, setReOpen] = useState(false);
  const [reDorm, setReDorm] = useState("");
  const [reOverrides, setReOverrides] = useState<Record<number, string>>({});
  const [reProposals, setReProposals] = useState<ReassignProposal[]>([]);
  const [reLoading, setReLoading] = useState(false);
  const [reBusy, setReBusy] = useState(false);
  const [reError, setReError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const LIMIT = 50;

  // Load reference data once
  useEffect(() => {
    Promise.all([
      fetch("/api/dorms?limit=200").then((r) => r.json()),
      fetch("/api/academic-years").then((r) => r.json()),
    ])
      .then(([d, y]) => { setDorms(d.dorms ?? d); setYears(y); })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (filterDorm) params.set("dormCode", filterDorm);
    if (filterClass) params.set("class", filterClass);
    if (filterYear) params.set("yearId", filterYear);
    const res = await fetch(`/api/allocation?${params}`);
    const data = await res.json();
    setAllocations(data.allocations ?? (Array.isArray(data) ? data : []));
    setTotal(data.total ?? (data.allocations ?? data).length);
    setLoading(false);
  }, [filterDorm, filterClass, filterYear, page]);

  useEffect(() => { load(); }, [load]);

  // Selection never survives a page or filter change
  useEffect(() => { setSelectedIds(new Set()); }, [filterDorm, filterClass, filterYear, page]);

  const allOnPageSelected = allocations.length > 0 && allocations.every((a) => selectedIds.has(a.assignId));

  function toggleOne(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds(allOnPageSelected ? new Set() : new Set(allocations.map((a) => a.assignId)));
  }

  const selectedAllocations = allocations.filter((a) => selectedIds.has(a.assignId));

  // Re-propose beds whenever the target dorm or a per-row override changes.
  useEffect(() => {
    if (!reOpen || !reDorm) { setReProposals([]); return; }
    let cancelled = false;
    setReLoading(true);
    setReError(null);
    fetch("/api/allocation/bulk-reassign/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assignIds: Array.from(selectedIds),
        targetDormCode: reDorm,
        overrides: reOverrides,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) { setReError(data.error ?? "Error"); setReProposals([]); return; }
        setReProposals(data.proposals ?? []);
      })
      .catch(() => { if (!cancelled) setReError("Network error"); })
      .finally(() => { if (!cancelled) setReLoading(false); });
    return () => { cancelled = true; };
  }, [reOpen, reDorm, reOverrides, selectedIds]);

  function openReassign() {
    setReDorm("");
    setReOverrides({});
    setReProposals([]);
    setReError(null);
    setReOpen(true);
  }

  function closeReassign() {
    setReOpen(false);
    setReOverrides({});
    setReProposals([]);
  }

  const reBlocking = reProposals.filter((p) => !p.bedNo);
  const reCanConfirm = !!reDorm && !reLoading && reProposals.length > 0 && reBlocking.length === 0;

  async function handleBulkReassign() {
    setReBusy(true);
    setReError(null);
    try {
      const res = await fetch("/api/allocation/bulk-reassign/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetDormCode: reDorm,
          moves: reProposals.map((p) => ({ assignId: p.assignId, bedNo: p.bedNo })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const detail = (data.conflicts ?? []).join("; ");
        setReError(`${data.error ?? "Error"}${detail ? `: ${detail}` : ""}`);
        return;
      }
      const conflictCount = (data.conflicts ?? []).length;
      setNotice(
        `${data.reassigned} student${data.reassigned !== 1 ? "s" : ""} re-assigned to ${dorms.find((d) => d.dormCode === reDorm)?.dName ?? reDorm}` +
        (conflictCount ? `; ${conflictCount} skipped: ${(data.conflicts as string[]).join("; ")}` : ".")
      );
      closeReassign();
      setSelectedIds(new Set());
      if (page !== 1) setPage(1); else load();
    } catch { setReError("Network error"); } finally { setReBusy(false); }
  }

  async function handleBulkUnassign() {
    if (!bulkConfirm) return;
    setBulkBusy(true);
    setBulkError(null);
    try {
      const payload =
        bulkConfirm === "selected"
          ? { assignIds: selectedAllocations.map((a) => a.assignId) }
          : {
              all: true,
              filters: {
                ...(filterDorm ? { dormCode: filterDorm } : {}),
                ...(filterClass ? { class: filterClass } : {}),
                ...(filterYear ? { yearId: Number(filterYear) } : {}),
              },
            };
      const res = await fetch("/api/allocation/bulk-unassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { setBulkError(data.error ?? "Error"); return; }
      const skippedCount = (data.skipped ?? []).length;
      setNotice(
        `${data.unassigned} student${data.unassigned !== 1 ? "s" : ""} un-assigned` +
        (skippedCount ? `; ${skippedCount} skipped (already closed, not found, or outside your dorm scope).` : ".")
      );
      setBulkConfirm(null);
      setSelectedIds(new Set());
      if (page !== 1) setPage(1); else load();
    } catch { setBulkError("Network error"); } finally { setBulkBusy(false); }
  }

  async function handleUnassign(a: Allocation) {
    if (!confirm(`Un-assign ${a.student.stName} from bed ${a.bed.bedNo}? This will free the bed.`)) return;
    setUnassigning(a.assignId);
    setError(null);
    try {
      const res = await fetch(`/api/allocation/${a.assignId}/unassign`, { method: "PATCH" });
      if (!res.ok) { const d = await res.json(); setError(d.error ?? "Error"); return; }
      load();
    } catch { setError("Network error"); } finally { setUnassigning(null); }
  }

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-primary">Bed Allocation</h1>
          <p className="text-xs text-neutral-text/50 mt-0.5">Assign students to beds, un-assign, or re-assign</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Link href="/dashboard/allocation/special"
            className="text-sm border border-primary/20 text-primary px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">
            Special Beds
          </Link>
          <Link href="/dashboard/allocation/bulk"
            className="bg-accent text-primary text-sm font-semibold px-4 py-2 rounded-sm hover:bg-accent/90 transition-colors">
            Bulk Allocate
          </Link>
          <button onClick={() => setPanel({ mode: "assign" })}
            className="bg-primary text-neutral text-sm font-semibold px-4 py-2 rounded-sm hover:bg-primary/90 transition-colors">
            + New Assignment
          </button>
        </div>
      </div>

      {/* Inline form panel */}
      {panel && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-4">
            {panel.mode === "reassign" ? `Re-assign — ${panel.allocation?.student.stName}` : "New Bed Assignment"}
          </h2>
          <AssignForm
            years={years}
            reAssignFor={panel.mode === "reassign" ? panel.allocation : undefined}
            onSuccess={() => { setPanel(null); load(); }}
            onCancel={() => setPanel(null)}
          />
        </div>
      )}

      {/* Global error */}
      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error} <button onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {notice && (
        <div className="border border-green-300 bg-green-50 text-green-800 text-sm px-4 py-3 rounded-sm mb-4">
          {notice} <button onClick={() => setNotice(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <select value={filterDorm} onChange={(e) => setFilterDorm(e.target.value)}
          className="border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <option value="">All Dorms</option>
          {dorms.map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName}</option>)}
        </select>
        <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)}
          className="border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <option value="">All Classes</option>
          {CLASS_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)}
          className="border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <option value="">All Years</option>
          {years.map((y) => <option key={y.yearId} value={y.yearId}>{y.label}</option>)}
        </select>
        <span className="self-center text-xs text-neutral-text/50 ml-auto">
          {loading ? "Loading…" : `${total} active allocation${total !== 1 ? "s" : ""}`}
        </span>
      </div>

      {/* ── Bulk action bar ─────────────────────────────────────── */}
      {!loading && allocations.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4 border border-primary/15 bg-primary/5 rounded-sm px-3 py-2">
          <span className="text-xs text-neutral-text/70 mr-auto">
            {selectedIds.size > 0 ? `${selectedIds.size} selected` : "Tick rows to un-assign several students at once"}
          </span>
          <button
            onClick={openReassign}
            disabled={selectedIds.size === 0}
            className="text-xs border border-primary/20 text-primary px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            Re-assign selected ({selectedIds.size})
          </button>
          <button
            onClick={() => { setBulkError(null); setBulkConfirm("selected"); }}
            disabled={selectedIds.size === 0}
            className="text-xs border border-red-200 text-red-600 px-3 py-1.5 rounded-sm hover:bg-red-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            Unassign selected ({selectedIds.size})
          </button>
          <button
            onClick={() => { setBulkError(null); setBulkConfirm("all"); }}
            disabled={total === 0}
            className="text-xs bg-red-600 text-white px-3 py-1.5 rounded-sm hover:bg-red-700 transition-colors disabled:opacity-40">
            Unassign all ({total})
          </button>
        </div>
      )}

      {reOpen && (
        <ConfirmModal
          wide
          title="Re-assign selected students"
          message="Choose one target dorm. Each student keeps their bed type (lower/upper) unless you change it. Special students only get single or lower beds."
          confirmLabel={`Re-assign ${reProposals.length || selectedIds.size}`}
          busyLabel="Re-assigning…"
          busy={reBusy}
          confirmDisabled={!reCanConfirm}
          error={reError}
          onConfirm={handleBulkReassign}
          onCancel={closeReassign}
        >
          <div className="mb-4">
            <label className="block text-sm font-medium text-neutral-text mb-1">
              Target dorm <span className="text-accent">*</span>
            </label>
            <select
              value={reDorm}
              onChange={(e) => { setReDorm(e.target.value); setReOverrides({}); }}
              className="w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <option value="">Select a dorm…</option>
              {dorms.map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName}</option>)}
            </select>
          </div>

          {reDorm && (
            <div className="mb-4 border border-primary/15 rounded-sm overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-primary/5 text-xs text-neutral-text/60">
                  <tr>
                    <th className="text-left px-3 py-2">Student</th>
                    <th className="text-left px-3 py-2">Current</th>
                    <th className="text-left px-3 py-2">Bed type</th>
                    <th className="text-left px-3 py-2">Proposed bed</th>
                  </tr>
                </thead>
                <tbody>
                  {reLoading && reProposals.length === 0 ? (
                    <tr><td colSpan={4} className="px-3 py-3 text-neutral-text/50">Finding beds…</td></tr>
                  ) : (
                    reProposals.map((p) => {
                      const current = selectedAllocations.find((a) => a.assignId === p.assignId);
                      return (
                        <tr key={p.assignId} className="border-t border-primary/10 align-top">
                          <td className="px-3 py-2">
                            <span className="font-medium text-primary">{p.stName}</span>
                            <span className="block font-mono text-xs text-neutral-text/50">{p.stAdmNo}</span>
                            {p.requiresSingleBed && (
                              <span className="inline-block mt-0.5 text-[10px] bg-accent/20 text-primary px-1.5 rounded-sm">Special</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs text-neutral-text/70">
                            {current ? `${current.bed.bedNo} (${CATEGORY_LABEL[current.bed.bedCategory] ?? current.bed.bedCategory})` : "—"}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              aria-label={`Bed type for ${p.stName}`}
                              value={p.category}
                              onChange={(e) => setReOverrides((o) => ({ ...o, [p.assignId]: e.target.value }))}
                              disabled={reLoading}
                              className="border border-primary/20 rounded-sm px-2 py-1 text-xs bg-neutral"
                            >
                              {p.allowedCategories.map((c) => (
                                <option key={c} value={c}>{CATEGORY_LABEL[c] ?? c}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            {p.bedNo ? (
                              <span className="font-mono text-xs">{p.bedNo}</span>
                            ) : p.reason === "same_dorm" ? (
                              <span className="text-xs text-red-600">Already in this dorm — untick this student</span>
                            ) : (
                              <span className="text-xs text-red-600">No vacant {CATEGORY_LABEL[p.category] ?? p.category} bed — change the type or untick</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {reBlocking.length > 0 && (
            <p className="text-xs text-red-600 mb-4">
              {reBlocking.length} student{reBlocking.length !== 1 ? "s" : ""} cannot be placed yet. Change their bed type, choose another dorm, or close this and untick them.
            </p>
          )}
        </ConfirmModal>
      )}

      {bulkConfirm && (
        <ConfirmModal
          title={bulkConfirm === "selected" ? "Un-assign selected students?" : "Un-assign ALL matching allocations?"}
          message={
            bulkConfirm === "selected"
              ? `${selectedAllocations.length} student${selectedAllocations.length !== 1 ? "s" : ""} will be un-assigned and their beds freed. History is kept.`
              : `All ${total} active allocation${total !== 1 ? "s" : ""} matching the current filters (` +
                `${filterDorm ? `dorm ${filterDorm}` : "all dorms"}, ${filterClass || "all classes"}, ` +
                `${filterYear ? (years.find((y) => String(y.yearId) === filterYear)?.label ?? filterYear) : "all years"}) ` +
                `will be un-assigned and their beds freed, across all pages. History is kept.`
          }
          items={bulkConfirm === "selected" ? selectedAllocations.map((a) => `${a.student.stName} (${a.student.stAdmNo}) — ${a.bed.bedNo}`) : undefined}
          confirmLabel={bulkConfirm === "selected" ? `Un-assign ${selectedAllocations.length}` : `Un-assign all ${total}`}
          busyLabel="Un-assigning…"
          destructive
          busy={bulkBusy}
          error={bulkError}
          onConfirm={handleBulkUnassign}
          onCancel={() => setBulkConfirm(null)}
        />
      )}

      {/* ── Top pagination ──────────────────────────────────────── */}
      <Pagination
        page={page}
        totalPages={Math.ceil(total / LIMIT)}
        total={total}
        limit={LIMIT}
        onPage={(p) => { setPage(p); window.scrollTo(0, 0); }}
      />

      {/* ── Desktop table ───────────────────────────────────────── */}
      <div className="hidden md:block border border-primary/15 rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
            <tr>
              <th className="px-4 py-2.5 w-8">
                <input type="checkbox" aria-label="Select all on this page"
                  checked={allOnPageSelected} onChange={toggleAll}
                  disabled={loading || allocations.length === 0} />
              </th>
              <th className="text-left px-4 py-2.5">Student</th>
              <th className="text-left px-4 py-2.5">Adm No.</th>
              <th className="text-left px-4 py-2.5">Class</th>
              <th className="text-left px-4 py-2.5">Dorm</th>
              <th className="text-left px-4 py-2.5">Bed</th>
              <th className="text-left px-4 py-2.5">Category</th>
              <th className="text-left px-4 py-2.5">Since</th>
              <th className="text-left px-4 py-2.5">Year</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <LoadingRows cols={10} rows={8} />
            ) : allocations.length === 0 ? (
              <tr><td colSpan={10}>
                <EmptyState icon="🛏️" title="No active allocations" description="Click '+ New Assignment' or 'Bulk Allocate' to assign students." />
              </td></tr>
            ) : (
              allocations.map((a) => (
                <tr key={a.assignId} className="border-t border-primary/10 hover:bg-primary/5 transition-colors">
                  <td className="px-4 py-2.5">
                    <input type="checkbox" aria-label={`Select ${a.student.stName}`}
                      checked={selectedIds.has(a.assignId)} onChange={() => toggleOne(a.assignId)} />
                  </td>
                  <td className="px-4 py-2.5 font-medium text-primary">{a.student.stName}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{a.student.stAdmNo}</td>
                  <td className="px-4 py-2.5">{a.student.cClass} {a.student.stream}</td>
                  <td className="px-4 py-2.5 text-neutral-text/70">{a.bed.dorm.dName}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{a.bed.bedNo}</td>
                  <td className="px-4 py-2.5 text-xs text-neutral-text/60">{CATEGORY_LABEL[a.bed.bedCategory] ?? a.bed.bedCategory}</td>
                  <td className="px-4 py-2.5 text-neutral-text/60 text-xs">
                    {new Date(a.startDate).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" })}
                  </td>
                  <td className="px-4 py-2.5 text-neutral-text/60 text-xs">{a.academicYear.label}</td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => setPanel({ mode: "reassign", allocation: a })}
                        className="text-xs text-primary underline hover:text-accent transition-colors">Re-assign</button>
                      <button onClick={() => handleUnassign(a)} disabled={unassigning === a.assignId}
                        className="text-xs text-red-600 underline hover:text-red-800 transition-colors disabled:opacity-40">
                        {unassigning === a.assignId ? "…" : "Un-assign"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ── Mobile cards ────────────────────────────────────────── */}
      <div className="md:hidden space-y-3">
        {!loading && allocations.length > 0 && (
          <label className="flex items-center gap-2 text-xs text-neutral-text/70 px-1">
            <input type="checkbox" checked={allOnPageSelected} onChange={toggleAll} />
            Select all on this page
          </label>
        )}
        {loading ? (
          <LoadingCards count={5} />
        ) : allocations.length === 0 ? (
          <EmptyState icon="🛏️" title="No active allocations" description="Tap '+ New Assignment' to allocate a student to a bed." />
        ) : (
          allocations.map((a) => (
            <div key={a.assignId} className="border border-primary/15 rounded-sm p-4">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" aria-label={`Select ${a.student.stName}`}
                    checked={selectedIds.has(a.assignId)} onChange={() => toggleOne(a.assignId)} />
                  <div>
                    <p className="font-semibold text-primary text-sm">{a.student.stName}</p>
                    <p className="font-mono text-xs text-neutral-text/50">{a.student.stAdmNo}</p>
                  </div>
                </div>
                <span className="text-xs text-neutral-text/50 bg-primary/5 px-2 py-0.5 rounded-sm">{a.academicYear.label}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-neutral-text/70 mb-3">
                <span><span className="text-neutral-text/40">Class:</span> {a.student.cClass} {a.student.stream}</span>
                <span><span className="text-neutral-text/40">Dorm:</span> {a.bed.dorm.dName}</span>
                <span><span className="text-neutral-text/40">Bed:</span> {a.bed.bedNo}</span>
                <span><span className="text-neutral-text/40">Category:</span> {CATEGORY_LABEL[a.bed.bedCategory] ?? a.bed.bedCategory}</span>
                <span><span className="text-neutral-text/40">Since:</span> {new Date(a.startDate).toLocaleDateString("en-KE", { day: "2-digit", month: "short" })}</span>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setPanel({ mode: "reassign", allocation: a })}
                  className="text-xs border border-primary/15 text-primary px-3 py-1 rounded-sm hover:bg-primary/5 transition-colors">Re-assign</button>
                <button onClick={() => handleUnassign(a)} disabled={unassigning === a.assignId}
                  className="text-xs border border-red-200 text-red-600 px-3 py-1 rounded-sm hover:bg-red-50 transition-colors disabled:opacity-40">
                  {unassigning === a.assignId ? "…" : "Un-assign"}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <Pagination
        page={page}
        totalPages={Math.ceil(total / LIMIT)}
        total={total}
        limit={LIMIT}
        onPage={(p) => { setPage(p); window.scrollTo(0, 0); }}
      />
    </div>
  );
}
