"use client";

import { useState, useEffect, useCallback } from "react";
import { EmptyState, LoadingRows, LoadingCards } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";

interface CleanerAssignment {
  id: number;
  isActive: boolean;
  student: { stAdmNo: string; stName: string; cClass: string; stream: string };
  group: {
    id: number;
    groupName: string;
    headcount: number;
    area: { name: string };
    supervisor: { stAdmNo: string; stName: string };
  };
  academicYear: { label: string };
  yearId: number;
}

interface CleaningArea { id: number; name: string }
interface CleaningGroup {
  id: number;
  groupName: string;
  headcount: number;
  condition: string;
  conditionValue: string | null;
  supervisor: { stName: string };
}
interface AcademicYear { yearId: number; label: string; isCurrent: boolean }
interface Student { stAdmNo: string; stName: string; cClass: string; stream: string }

const CLASS_OPTIONS = ["F3", "F4", "G10", "G11", "G12"];

// ── Mass Unassign Panel ────────────────────────────────────────────────────
function MassUnassignPanel({
  years,
  areas,
  onSuccess,
  onCancel,
}: {
  years: AcademicYear[];
  areas: CleaningArea[];
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [yearId, setYearId] = useState<number>(
    years.find((y) => y.isCurrent)?.yearId ?? years[0]?.yearId ?? 0,
  );
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [targetAreaId, setTargetAreaId] = useState<string>("");
  const [removeAll, setRemoveAll] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ unassigned: number } | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  function toggleClass(cls: string) {
    setSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls],
    );
  }

  async function handleUnassign() {
    if (!confirmed) { setError("Please confirm you understand this will remove assignments."); return; }
    if (!removeAll && selectedClasses.length === 0) {
      setError("Select at least one class, or enable 'Remove All'.");
      return;
    }
    setLoading(true); setError(null); setResult(null);
    try {
      const payload: Record<string, unknown> = { yearId };
      if (removeAll) {
        payload.mode = "all";
      } else {
        payload.classes = selectedClasses;
      }
      if (targetAreaId) payload.areaId = Number(targetAreaId);

      const res = await fetch("/api/cleaner-assignments/mass-unassign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Unassign failed"); return; }
      setResult(data);
      setConfirmed(false);
      onSuccess();
    } catch { setError("Network error"); } finally { setLoading(false); }
  }

  const selectCls = "border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
  const canUnassign = removeAll || selectedClasses.length > 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Year */}
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Academic Year</label>
          <select value={yearId} onChange={(e) => setYearId(Number(e.target.value))} className={selectCls}>
            {years.map((y) => (
              <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>
            ))}
          </select>
        </div>

        {/* Area filter */}
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Target Area</label>
          <select value={targetAreaId} onChange={(e) => setTargetAreaId(e.target.value)} className={selectCls}>
            <option value="">All Areas</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <p className="text-xs text-neutral-text/40 mt-0.5">
            {targetAreaId ? "Only assignments in this area will be removed." : "Assignments across all areas will be removed."}
          </p>
        </div>
      </div>

      {/* Mode toggle */}
      <div className="flex items-start gap-3 border border-red-200 rounded-sm px-4 py-3 bg-red-50">
        <input
          type="checkbox"
          id="removeAll"
          checked={removeAll}
          onChange={(e) => { setRemoveAll(e.target.checked); if (e.target.checked) setSelectedClasses([]); }}
          className="mt-0.5 cursor-pointer"
        />
        <label htmlFor="removeAll" className="cursor-pointer">
          <span className="text-sm font-medium text-red-800 block">Remove All Assignments</span>
          <span className="text-xs text-red-700/70">
            Ignores the class filter — removes every active assignment for the selected year (and area, if chosen).
          </span>
        </label>
      </div>

      {/* Class picker */}
      {!removeAll && (
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Classes to Remove</label>
          <div className="flex flex-wrap gap-2">
            {CLASS_OPTIONS.map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => toggleClass(cls)}
                className={`text-sm font-medium px-3 py-1 rounded-sm border transition-colors ${
                  selectedClasses.includes(cls)
                    ? "bg-red-600 text-white border-red-600"
                    : "bg-neutral text-primary border-primary/20 hover:border-primary/50"
                }`}
              >
                {cls}
              </button>
            ))}
          </div>
          {selectedClasses.length > 0 && (
            <p className="text-xs text-neutral-text/50 mt-1">Will unassign students from: {selectedClasses.join(", ")}</p>
          )}
        </div>
      )}

      {/* Confirmation checkbox */}
      <div className="flex items-start gap-3 border border-orange-200 rounded-sm px-4 py-3 bg-orange-50">
        <input
          type="checkbox"
          id="confirmUnassign"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 cursor-pointer"
        />
        <label htmlFor="confirmUnassign" className="text-sm text-orange-800 cursor-pointer">
          I understand this will permanently remove the selected cleaning assignments.
        </label>
      </div>

      {error && (
        <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>
      )}

      {result && (
        <div className="border border-green-300 bg-green-50 rounded-sm px-4 py-3">
          <p className="text-sm font-semibold text-green-800">
            ✓ {result.unassigned} assignment{result.unassigned !== 1 ? "s" : ""} removed.
          </p>
        </div>
      )}

      <div className="flex gap-3">
        <button
          onClick={handleUnassign}
          disabled={loading || !canUnassign || !confirmed}
          className="bg-red-600 text-white text-sm font-semibold px-5 py-2 rounded-sm hover:bg-red-700 transition-colors disabled:opacity-50"
        >
          {loading ? "Removing…" : removeAll ? "Remove All Assignments" : "Remove Selected"}
        </button>
        <button
          onClick={onCancel}
          className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}

// ── Mass Assign Panel ──────────────────────────────────────────────────────
function MassAssignPanel({
  years,
  areas,
  onSuccess,
  onCancel,
}: {
  years: AcademicYear[];
  areas: CleaningArea[];
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [yearId, setYearId] = useState<number>(
    years.find((y) => y.isCurrent)?.yearId ?? years[0]?.yearId ?? 0,
  );
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [targetAreaId, setTargetAreaId] = useState<string>("");   // "" = all areas
  const [allUnassigned, setAllUnassigned] = useState(false);      // assign everyone without a duty
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    assigned: number;
    skipped: number;
    totalEligible: number;
    groups: { groupId: number; groupName: string; areaName?: string; filled: number; headcount: number }[];
  } | null>(null);

  function toggleClass(cls: string) {
    setSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls],
    );
  }

  async function handleAssign() {
    if (!allUnassigned && selectedClasses.length === 0) {
      setError("Select at least one class, or enable 'Assign All Unassigned'.");
      return;
    }
    setLoading(true); setError(null); setResult(null);
    try {
      const payload: Record<string, unknown> = { yearId };
      if (allUnassigned) {
        payload.mode = "all_unassigned";
      } else {
        payload.classes = selectedClasses;
      }
      if (targetAreaId) payload.areaId = Number(targetAreaId);

      const res = await fetch("/api/cleaner-assignments/mass-assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Assignment failed"); return; }
      setResult(data);
      onSuccess();
    } catch { setError("Network error"); } finally { setLoading(false); }
  }

  const selectCls = "border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  const canAssign = allUnassigned || selectedClasses.length > 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Year */}
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Academic Year</label>
          <select value={yearId} onChange={(e) => setYearId(Number(e.target.value))} className={selectCls}>
            {years.map((y) => (
              <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>
            ))}
          </select>
        </div>

        {/* Area selector */}
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Target Area</label>
          <select value={targetAreaId} onChange={(e) => setTargetAreaId(e.target.value)} className={selectCls}>
            <option value="">All Areas (fill every active group)</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <p className="text-xs text-neutral-text/40 mt-0.5">
            {targetAreaId ? "Only groups in this area will receive students." : "Students will be distributed across all active groups."}
          </p>
        </div>
      </div>

      {/* Mode toggle */}
      <div className="flex items-start gap-3 border border-primary/15 rounded-sm px-4 py-3 bg-primary/5">
        <input
          type="checkbox"
          id="allUnassigned"
          checked={allUnassigned}
          onChange={(e) => { setAllUnassigned(e.target.checked); if (e.target.checked) setSelectedClasses([]); }}
          className="mt-0.5 cursor-pointer"
        />
        <label htmlFor="allUnassigned" className="cursor-pointer">
          <span className="text-sm font-medium text-primary block">Assign All Unassigned Students</span>
          <span className="text-xs text-neutral-text/50">
            Ignores the class filter — assigns every active student in this year who does not yet have a cleaning duty (prefects and secretaries still excluded).
          </span>
        </label>
      </div>

      {/* Class picker — hidden when allUnassigned is on */}
      {!allUnassigned && (
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">Classes to Assign</label>
          <div className="flex flex-wrap gap-2">
            {CLASS_OPTIONS.map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => toggleClass(cls)}
                className={`text-sm font-medium px-3 py-1 rounded-sm border transition-colors ${
                  selectedClasses.includes(cls)
                    ? "bg-primary text-neutral border-primary"
                    : "bg-neutral text-primary border-primary/20 hover:border-primary/50"
                }`}
              >
                {cls}
              </button>
            ))}
          </div>
          {selectedClasses.length > 0 && (
            <p className="text-xs text-neutral-text/50 mt-1">Selected: {selectedClasses.join(", ")}</p>
          )}
        </div>
      )}

      {error && (
        <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>
      )}

      {/* Result summary */}
      {result && (
        <div className="border border-green-300 bg-green-50 rounded-sm p-4 space-y-2">
          <p className="text-sm font-semibold text-green-800">
            ✓ {result.assigned} student{result.assigned !== 1 ? "s" : ""} assigned
            {result.skipped > 0 && ` · ${result.skipped} left unassigned (all groups full or no matching students)`}
          </p>
          {result.groups.filter((g) => g.filled > 0).length > 0 && (
            <div className="overflow-x-auto">
              <table className="text-xs w-full">
                <thead>
                  <tr className="text-green-700 border-b border-green-200">
                    <th className="text-left pb-1">Area / Group</th>
                    <th className="text-center pb-1">Newly Assigned</th>
                    <th className="text-center pb-1">Capacity</th>
                  </tr>
                </thead>
                <tbody>
                  {result.groups.filter((g) => g.filled > 0).map((g) => (
                    <tr key={g.groupId} className="text-green-800">
                      <td className="py-0.5">{g.areaName ? `${g.areaName} / ` : ""}{g.groupName}</td>
                      <td className="text-center">{g.filled}</td>
                      <td className="text-center">{g.headcount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-3">
        <button
          onClick={handleAssign}
          disabled={loading || !canAssign}
          className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {loading ? "Assigning…" : allUnassigned ? "Assign All Unassigned" : "Assign Now"}
        </button>
        <button
          onClick={onCancel}
          className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}

// ── Manual Assign Form ─────────────────────────────────────────────────────
function AssignForm({
  years,
  onSuccess,
  onCancel,
}: {
  years: AcademicYear[];
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [yearId, setYearId] = useState<number>(
    years.find((y) => y.isCurrent)?.yearId ?? years[0]?.yearId ?? 0,
  );
  const [areas, setAreas] = useState<CleaningArea[]>([]);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [groupsForArea, setGroupsForArea] = useState<CleaningGroup[]>([]);
  const [groupId, setGroupId] = useState<number | null>(null);
  const [studentSearch, setStudentSearch] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load areas once
  useEffect(() => {
    fetch("/api/cleaning-areas")
      .then((r) => r.json())
      .then((d) => setAreas(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, []);

  // Load groups when area or year changes
  useEffect(() => {
    if (!areaId || !yearId) { setGroupsForArea([]); setGroupId(null); return; }
    fetch(`/api/cleaning-groups?areaId=${areaId}&yearId=${yearId}`)
      .then((r) => r.json())
      .then((d) => { setGroupsForArea(Array.isArray(d) ? d : []); setGroupId(null); })
      .catch(() => {});
  }, [areaId, yearId]);

  // Student search debounce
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent || !groupId || !yearId) { setError("All fields are required"); return; }
    setSaving(true); setError(null);
    try {
      const res = await fetch("/api/cleaner-assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stAdmNo: selectedStudent.stAdmNo, groupId, yearId }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error saving"); return; }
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
        <select value={yearId} onChange={(e) => { setYearId(Number(e.target.value)); setGroupId(null); }} className={fieldCls}>
          {years.map((y) => (
            <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>
          ))}
        </select>
      </div>

      {/* Area */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Cleaning Area <span className="text-accent">*</span></label>
        <select value={areaId ?? ""} onChange={(e) => setAreaId(Number(e.target.value) || null)} className={fieldCls}>
          <option value="">Select area…</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>

      {/* Group */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Group <span className="text-accent">*</span></label>
        <select
          value={groupId ?? ""}
          onChange={(e) => setGroupId(Number(e.target.value) || null)}
          disabled={!areaId}
          className={fieldCls}
        >
          <option value="">{areaId ? "Select group…" : "Select area first"}</option>
          {groupsForArea.map((g) => (
            <option key={g.id} value={g.id}>
              {g.groupName} ({g.headcount} spots)
              {g.condition !== "open" ? ` — ${g.condition === "stream_only" ? "Stream" : "Class"}: ${g.conditionValue}` : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Student */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Student <span className="text-accent">*</span></label>
        {selectedStudent ? (
          <div className="flex items-center justify-between border border-primary/20 rounded-sm px-3 py-2 bg-primary/5">
            <span className="text-sm">
              <span className="font-medium text-primary">{selectedStudent.stName}</span>
              <span className="text-neutral-text/50 ml-2 font-mono text-xs">{selectedStudent.stAdmNo}</span>
              <span className="ml-2 text-xs text-neutral-text/50">{selectedStudent.cClass} {selectedStudent.stream}</span>
            </span>
            <button type="button" onClick={() => { setSelectedStudent(null); setStudentSearch(""); }} className="text-xs text-neutral-text/50 hover:text-red-500 transition-colors ml-2">✕</button>
          </div>
        ) : (
          <div className="relative">
            <input
              value={studentSearch}
              onChange={(e) => { setStudentSearch(e.target.value); setSelectedStudent(null); }}
              placeholder="Search by name or admission no…"
              className={fieldCls}
            />
            {students.length > 0 && (
              <ul className="absolute z-20 left-0 right-0 top-full mt-0.5 border border-primary/15 bg-neutral rounded-sm max-h-48 overflow-y-auto">
                {students.map((s) => (
                  <li key={s.stAdmNo}>
                    <button
                      type="button"
                      onClick={() => { setSelectedStudent(s); setStudents([]); setStudentSearch(s.stName); }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-primary/5 transition-colors"
                    >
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

      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving} className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Saving…" : "Assign Student"}
        </button>
        <button type="button" onClick={onCancel} className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">Cancel</button>
      </div>
    </form>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function CleanersPage() {
  const [assignments, setAssignments] = useState<CleanerAssignment[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [areas, setAreas] = useState<CleaningArea[]>([]);
  const [filterYear, setFilterYear] = useState("");
  const [filterArea, setFilterArea] = useState("");
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState<"none" | "assign" | "mass" | "unassign">("none");
  const [removing, setRemoving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const LIMIT = 50;

  useEffect(() => {
    Promise.all([
      fetch("/api/academic-years").then((r) => r.json()),
      fetch("/api/cleaning-areas").then((r) => r.json()),
    ])
      .then(([y, a]) => {
        setYears(y);
        setAreas(Array.isArray(a) ? a : []);
        const current = y.find((yr: AcademicYear) => yr.isCurrent);
        if (current) setFilterYear(String(current.yearId));
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (filterYear) params.set("yearId", filterYear);
    if (filterArea) params.set("areaId", filterArea);
    const res = await fetch(`/api/cleaner-assignments?${params}`);
    const data = await res.json();
    setAssignments(data.data ?? (Array.isArray(data) ? data : []));
    setTotal(data.total ?? 0);
    setLoading(false);
  }, [filterYear, filterArea, page]);

  useEffect(() => { load(); }, [load]);

  async function handleRemove(a: CleanerAssignment) {
    if (!confirm(`Remove ${a.student.stName} from ${a.group.area.name} / ${a.group.groupName}?`)) return;
    setRemoving(a.id);
    setError(null);
    try {
      const res = await fetch(`/api/cleaner-assignments/${a.id}`, { method: "PATCH" });
      if (!res.ok) { const d = await res.json(); setError(d.error ?? "Error"); return; }
      load();
    } catch { setError("Network error"); } finally { setRemoving(null); }
  }

  const selectCls = "border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-primary">Cleaners</h1>
          <p className="text-xs text-neutral-text/50 mt-0.5">Manage cleaning duty assignments</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setActivePanel(activePanel === "mass" ? "none" : "mass")}
            className="bg-primary text-neutral text-sm font-semibold px-4 py-2 rounded-sm hover:bg-primary/90 transition-colors"
          >
            ⚡ Mass Assign
          </button>
          <button
            onClick={() => setActivePanel(activePanel === "unassign" ? "none" : "unassign")}
            className="bg-red-600 text-white text-sm font-semibold px-4 py-2 rounded-sm hover:bg-red-700 transition-colors"
          >
            🗑 Mass Unassign
          </button>
          <button
            onClick={() => setActivePanel(activePanel === "assign" ? "none" : "assign")}
            className="bg-accent text-primary text-sm font-semibold px-4 py-2 rounded-sm hover:bg-accent/90 transition-colors"
          >
            + Assign Student
          </button>
        </div>
      </div>

      {/* Mass Unassign Panel */}
      {activePanel === "unassign" && (
        <div className="border border-red-200 bg-red-50/50 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-red-800 mb-1">Mass Unassign Cleaning Duties</h2>
          <p className="text-xs text-red-700/70 mb-4">
            Removes active cleaning assignments. Use class filters to target specific groups, or select an area to restrict removal to that area only. This action cannot be undone.
          </p>
          <MassUnassignPanel
            years={years}
            areas={areas}
            onSuccess={() => { load(); }}
            onCancel={() => setActivePanel("none")}
          />
        </div>
      )}

      {/* Mass Assign Panel */}
      {activePanel === "mass" && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-1">Mass Assign Cleaning Duties</h2>
          <p className="text-xs text-neutral-text/50 mb-4">
            Distributes students into groups that still have open spots, filling each group up to its headcount. Students already assigned, prefects, and dorm secretaries are automatically skipped — safe to run again at any time to fill remaining capacity. Stream and class conditions on each group are always enforced.
          </p>
          <MassAssignPanel
            years={years}
            areas={areas}
            onSuccess={() => { load(); }}
            onCancel={() => setActivePanel("none")}
          />
        </div>
      )}

      {/* Manual Assign Panel */}
      {activePanel === "assign" && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-4">Manual Assignment</h2>
          <AssignForm
            years={years}
            onSuccess={() => { setActivePanel("none"); load(); }}
            onCancel={() => setActivePanel("none")}
          />
        </div>
      )}

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error}{" "}
          <button onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <select value={filterYear} onChange={(e) => { setFilterYear(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">All Years</option>
          {years.map((y) => (
            <option key={y.yearId} value={y.yearId}>{y.label}</option>
          ))}
        </select>
        <select value={filterArea} onChange={(e) => { setFilterArea(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">All Areas</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <span className="self-center text-xs text-neutral-text/50 ml-auto">
          {loading ? "Loading…" : `${total} assignment${total !== 1 ? "s" : ""}`}
        </span>
      </div>

      <Pagination
        page={page}
        totalPages={Math.ceil(total / LIMIT)}
        total={total}
        limit={LIMIT}
        onPage={(p) => { setPage(p); window.scrollTo(0, 0); }}
      />

      {/* Desktop table */}
      <div className="hidden md:block border border-primary/15 rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-2.5">Student</th>
              <th className="text-left px-4 py-2.5">Adm No.</th>
              <th className="text-left px-4 py-2.5">Class</th>
              <th className="text-left px-4 py-2.5">Area</th>
              <th className="text-left px-4 py-2.5">Group</th>
              <th className="text-left px-4 py-2.5">Supervisor</th>
              <th className="text-left px-4 py-2.5">Year</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <LoadingRows cols={8} rows={6} />
            ) : assignments.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState icon="🧹" title="No assignments yet" description="Use 'Mass Assign' to distribute students or '+ Assign Student' for manual assignment." />
                </td>
              </tr>
            ) : (
              assignments.map((a) => (
                <tr key={a.id} className="border-t border-primary/10 hover:bg-primary/5 transition-colors">
                  <td className="px-4 py-2.5 font-medium text-primary">{a.student.stName}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{a.student.stAdmNo}</td>
                  <td className="px-4 py-2.5">{a.student.cClass} {a.student.stream}</td>
                  <td className="px-4 py-2.5 text-neutral-text/70">{a.group.area.name}</td>
                  <td className="px-4 py-2.5">
                    <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-sm font-medium">
                      {a.group.groupName}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-neutral-text/60 text-xs">{a.group.supervisor.stName}</td>
                  <td className="px-4 py-2.5 text-neutral-text/60 text-xs">{a.academicYear.label}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleRemove(a)}
                      disabled={removing === a.id}
                      className="text-xs text-red-600 underline hover:text-red-800 transition-colors disabled:opacity-40"
                    >
                      {removing === a.id ? "…" : "Remove"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <LoadingCards count={4} />
        ) : assignments.length === 0 ? (
          <EmptyState icon="🧹" title="No assignments yet" description="Tap 'Mass Assign' to distribute students." />
        ) : (
          assignments.map((a) => (
            <div key={a.id} className="border border-primary/15 rounded-sm p-4">
              <div className="flex items-start justify-between mb-1">
                <div>
                  <p className="font-semibold text-primary text-sm">{a.student.stName}</p>
                  <p className="font-mono text-xs text-neutral-text/50">{a.student.stAdmNo}</p>
                </div>
                <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-sm font-medium shrink-0 ml-2">
                  {a.group.groupName}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-neutral-text/70 mt-2 mb-3">
                <span><span className="text-neutral-text/40">Class:</span> {a.student.cClass} {a.student.stream}</span>
                <span><span className="text-neutral-text/40">Area:</span> {a.group.area.name}</span>
                <span><span className="text-neutral-text/40">Supervisor:</span> {a.group.supervisor.stName}</span>
                <span><span className="text-neutral-text/40">Year:</span> {a.academicYear.label}</span>
              </div>
              <button
                onClick={() => handleRemove(a)}
                disabled={removing === a.id}
                className="text-xs border border-red-200 text-red-600 px-3 py-1 rounded-sm hover:bg-red-50 transition-colors disabled:opacity-40"
              >
                {removing === a.id ? "Removing…" : "Remove"}
              </button>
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
