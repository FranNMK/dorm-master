"use client";

import { useState, useEffect, useCallback } from "react";
import { EmptyState, LoadingRows, LoadingCards } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import {
  isAnyRowDirty,
  useUnsavedChangesWarning,
  saveDraft,
  loadDraft,
  hasDraft,
  clearDraft,
} from "@/lib/unsaved-changes";

interface Prefect {
  id: number;
  roleName: string;
  scope: string;
  isActive: boolean;
  student: { stAdmNo: string; stName: string; cClass: string; stream: string };
  academicYear: { label: string };
  yearId: number;
}
interface AcademicYear { yearId: number; label: string; isCurrent: boolean }
interface Student { stAdmNo: string; stName: string; cClass: string; stream: string }

const SCOPE_OPTIONS = [
  { value: "dormitory", label: "Dormitory" },
  { value: "tuition",   label: "Tuition" },
  { value: "both",      label: "Both" },
];

function formatScope(scope: string) {
  return SCOPE_OPTIONS.find((s) => s.value === scope)?.label ?? scope;
}

// ── Assign Form ────────────────────────────────────────────────────────────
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
  const [roleName, setRoleName] = useState("");
  const [scope, setScope] = useState("dormitory");
  const [studentSearch, setStudentSearch] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    if (!selectedStudent || !yearId || !roleName.trim() || !scope) {
      setError("All fields are required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/prefects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stAdmNo: selectedStudent.stAdmNo, yearId, roleName, scope }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error saving"); return; }
      onSuccess();
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  }

  const fieldCls =
    "w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
      {error && (
        <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">
          {error}
        </div>
      )}

      {/* Academic Year */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">
          Academic Year <span className="text-accent">*</span>
        </label>
        <select value={yearId} onChange={(e) => setYearId(Number(e.target.value))} className={fieldCls}>
          {years.map((y) => (
            <option key={y.yearId} value={y.yearId}>
              {y.label}{y.isCurrent ? " (current)" : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Role Name */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">
          Role Name <span className="text-accent">*</span>
        </label>
        <input
          value={roleName}
          onChange={(e) => setRoleName(e.target.value)}
          placeholder="e.g. Head Boy, Sports Captain, Dining Captain…"
          className={fieldCls}
        />
      </div>

      {/* Scope */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">
          Scope <span className="text-accent">*</span>
        </label>
        <select value={scope} onChange={(e) => setScope(e.target.value)} className={fieldCls}>
          {SCOPE_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {/* Student autocomplete */}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">
          Student <span className="text-accent">*</span>
        </label>
        {selectedStudent ? (
          <div className="flex items-center justify-between border border-primary/20 rounded-sm px-3 py-2 bg-primary/5">
            <span className="text-sm">
              <span className="font-medium text-primary">{selectedStudent.stName}</span>
              <span className="text-neutral-text/50 ml-2 font-mono text-xs">{selectedStudent.stAdmNo}</span>
              <span className="ml-2 text-xs text-neutral-text/50">{selectedStudent.cClass} {selectedStudent.stream}</span>
            </span>
            <button
              type="button"
              onClick={() => { setSelectedStudent(null); setStudentSearch(""); }}
              className="text-xs text-neutral-text/50 hover:text-red-500 transition-colors ml-2"
            >
              ✕
            </button>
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
        <button
          type="submit"
          disabled={saving}
          className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {saving ? "Saving…" : "Assign Prefect"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── Mass-assign form ───────────────────────────────────────────────────────

const MAX_BULK_ROWS = 10;
const BULK_DRAFT_KEY = "prefects-bulk";

interface BulkPrefectRow {
  student: Student | null;
  search: string;
  roleName: string;
  scope: string;
}
interface BulkDraft { yearId: number; rows: BulkPrefectRow[] }
type BulkField = "student" | "roleName" | "scope" | "row";
type BulkRowErrors = Record<number, Partial<Record<BulkField, string>>>;

const emptyRow = (): BulkPrefectRow => ({ student: null, search: "", roleName: "", scope: "dormitory" });

/** Only user-entered data counts as dirty (the default scope and the year do not). */
const dirtyView = (r: BulkPrefectRow): Record<string, unknown> => ({
  student: r.student?.stAdmNo ?? "",
  search: r.search,
  roleName: r.roleName,
  scope: r.scope === "dormitory" ? "" : r.scope,
});

const bulkInputCls = (err?: string) =>
  `w-full border rounded-sm px-2 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${err ? "border-red-400" : "border-primary/20"}`;

function StudentPicker({
  student,
  search,
  label,
  error,
  onSearch,
  onSelect,
}: {
  student: Student | null;
  search: string;
  label: string;
  error?: string;
  onSearch: (text: string) => void;
  onSelect: (s: Student | null) => void;
}) {
  const [suggestions, setSuggestions] = useState<Student[]>([]);

  useEffect(() => {
    if (!search.trim() || student) return;
    const t = setTimeout(() => {
      fetch(`/api/students?search=${encodeURIComponent(search)}&status=active&limit=10`)
        .then((r) => r.json())
        .then((d) => setSuggestions(d.students ?? []))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [search, student]);

  if (student) {
    return (
      <div className={`flex items-center justify-between border rounded-sm px-2 py-1.5 bg-primary/5 ${error ? "border-red-400" : "border-primary/20"}`}>
        <span className="text-sm truncate">
          <span className="font-medium text-primary">{student.stName}</span>
          <span className="text-neutral-text/50 ml-2 font-mono text-xs">{student.stAdmNo}</span>
          <span className="ml-2 text-xs text-neutral-text/50">{student.cClass} {student.stream}</span>
        </span>
        <button
          type="button"
          onClick={() => { onSelect(null); onSearch(""); }}
          aria-label={`clear ${label}`}
          className="text-xs text-neutral-text/50 hover:text-red-500 transition-colors ml-2"
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div>
      <input
        value={search}
        onChange={(e) => { onSearch(e.target.value); if (!e.target.value.trim()) setSuggestions([]); }}
        placeholder="Search by name or admission no…"
        aria-label={label}
        className={bulkInputCls(error)}
      />
      {search.trim() && suggestions.length > 0 && (
        <ul className="mt-0.5 border border-primary/15 bg-neutral rounded-sm max-h-40 overflow-y-auto">
          {suggestions.map((s) => (
            <li key={s.stAdmNo}>
              <button
                type="button"
                onClick={() => { onSelect(s); setSuggestions([]); onSearch(s.stName); }}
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
  );
}

function BulkPrefectForm({
  years,
  onSaved,
  onSuccess,
  onCancel,
}: {
  years: AcademicYear[];
  /** Called after any rows were saved (list refresh) while failed rows remain in the form. */
  onSaved: () => void;
  /** Called when every row was saved; the parent closes the panel. */
  onSuccess: () => void;
  onCancel: () => void;
}) {
  // Rows are restored if the user switched to another tab and came back.
  const [draft] = useState(() => loadDraft<BulkDraft>(BULK_DRAFT_KEY));
  const [rows, setRows] = useState<BulkPrefectRow[]>(draft?.rows ?? [emptyRow()]);
  const [yearId, setYearId] = useState<number>(draft?.yearId ?? 0);
  const [rowErrors, setRowErrors] = useState<BulkRowErrors>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Years load asynchronously on the page; default to the current year once available.
  useEffect(() => {
    if (yearId || years.length === 0) return;
    setYearId(years.find((y) => y.isCurrent)?.yearId ?? years[0].yearId);
  }, [years, yearId]);

  const dirty = isAnyRowDirty(rows.map(dirtyView));
  const confirmDiscard = useUnsavedChangesWarning(dirty);

  // Keep the draft in memory so leaving this tab does not lose the rows.
  useEffect(() => { saveDraft<BulkDraft>(BULK_DRAFT_KEY, { yearId, rows }, dirty); }, [rows, yearId, dirty]);

  function patchRow(i: number, patch: Partial<BulkPrefectRow>) {
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
    setRowErrors((errs) => (errs[i] ? { ...errs, [i]: {} } : errs));
  }
  function addRow() {
    setRows((rs) => (rs.length < MAX_BULK_ROWS ? [...rs, emptyRow()] : rs));
  }
  function removeRow(i: number) {
    setRows((rs) => (rs.length > 1 ? rs.filter((_, k) => k !== i) : rs));
    setRowErrors({}); // indices shift
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const local: BulkRowErrors = {};
    rows.forEach((r, i) => {
      if (!r.student) local[i] = { ...local[i], student: "Select a student" };
      if (!r.roleName.trim()) local[i] = { ...local[i], roleName: "Role name is required" };
    });
    setRowErrors(local);
    if (!yearId) { setError("Select an academic year"); return; }
    if (Object.keys(local).length > 0) { setError("Fix the highlighted rows. Nothing was saved."); return; }

    setSaving(true);
    try {
      const res = await fetch("/api/prefects/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yearId,
          rows: rows.map((r) => ({ stAdmNo: r.student!.stAdmNo, roleName: r.roleName, scope: r.scope })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const mapped: BulkRowErrors = {};
        for (const issue of (data.issues ?? []) as { path: string; message: string }[]) {
          const m = /^rows\.(\d+)\.(\w+)$/.exec(issue.path);
          if (m) {
            const field: BulkField = m[2] === "stAdmNo" ? "student" : (m[2] as BulkField);
            mapped[Number(m[1])] = { ...mapped[Number(m[1])], [field]: issue.message };
          }
        }
        setRowErrors(mapped);
        setError(`${data.error ?? "Error"}. Nothing was saved.`);
        return;
      }

      const results = (data.results ?? []) as { index: number; ok: boolean; message?: string }[];
      const failed = results.filter((r) => !r.ok);
      if (failed.length === 0) {
        clearDraft(BULK_DRAFT_KEY);
        onSuccess();
        return;
      }
      if (data.saved > 0) onSaved();

      // Partial success: saved rows leave the form, failed rows stay with their reasons.
      const failedIdx = new Set(failed.map((f) => f.index));
      setRows(rows.filter((_, i) => failedIdx.has(i)));
      const mapped: BulkRowErrors = {};
      failed.forEach((f, k) => { mapped[k] = { row: f.message ?? "Could not be saved" }; });
      setRowErrors(mapped);
      if (data.saved > 0) setNotice(`${data.saved} prefect${data.saved !== 1 ? "s" : ""} saved.`);
      setError(`${failed.length} row${failed.length !== 1 ? "s" : ""} could not be saved. Fix them and save again.`);
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {notice && (
        <div className="text-sm text-green-700 border border-green-300 bg-green-50 px-3 py-2 rounded-sm">{notice}</div>
      )}
      {error && (
        <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>
      )}

      <div className="max-w-xs">
        <label className="block text-sm font-medium text-neutral-text mb-1">
          Academic Year <span className="text-accent">*</span>
        </label>
        <select
          value={yearId}
          onChange={(e) => setYearId(Number(e.target.value))}
          aria-label="academic year"
          className={bulkInputCls()}
        >
          {years.map((y) => (
            <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="text-left text-xs text-neutral-text/60">
              <th className="w-8 pb-1 font-medium">#</th>
              <th className="pb-1 pr-2 font-medium">Student<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium w-56">Role Name<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium w-36">Scope<span className="text-accent ml-0.5">*</span></th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const re = rowErrors[i] ?? {};
              return (
                <tr key={i} className="align-top">
                  <td className="py-1 pr-2 text-xs text-neutral-text/50">{i + 1}</td>
                  <td className="py-1 pr-2">
                    <StudentPicker
                      student={r.student}
                      search={r.search}
                      label={`student row ${i + 1}`}
                      error={re.student ?? re.row}
                      onSearch={(text) => patchRow(i, { search: text })}
                      onSelect={(s) => patchRow(i, { student: s })}
                    />
                    {re.student && <p className="text-xs text-red-600 mt-0.5">{re.student}</p>}
                    {re.row && <p className="text-xs text-red-600 mt-0.5">{re.row}</p>}
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      value={r.roleName}
                      onChange={(e) => patchRow(i, { roleName: e.target.value })}
                      placeholder="e.g. Head Boy"
                      aria-label={`role row ${i + 1}`}
                      className={bulkInputCls(re.roleName)}
                    />
                    {re.roleName && <p className="text-xs text-red-600 mt-0.5">{re.roleName}</p>}
                  </td>
                  <td className="py-1 pr-2">
                    <select
                      value={r.scope}
                      onChange={(e) => patchRow(i, { scope: e.target.value })}
                      aria-label={`scope row ${i + 1}`}
                      className={bulkInputCls(re.scope)}
                    >
                      {SCOPE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                    {re.scope && <p className="text-xs text-red-600 mt-0.5">{re.scope}</p>}
                  </td>
                  <td className="py-1">
                    <button
                      type="button"
                      onClick={() => removeRow(i)}
                      disabled={rows.length <= 1}
                      aria-label={`Remove row ${i + 1}`}
                      className="text-red-600 hover:text-red-800 disabled:opacity-30 disabled:cursor-not-allowed px-1.5 py-1"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={addRow}
          disabled={rows.length >= MAX_BULK_ROWS}
          className="text-sm border border-primary/20 text-primary px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          + Add row
        </button>
        <span className="text-xs text-neutral-text/50">{rows.length} of {MAX_BULK_ROWS} rows</span>
      </div>

      <div className="flex gap-3 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {saving ? "Saving…" : `Save ${rows.length} Row${rows.length !== 1 ? "s" : ""}`}
        </button>
        <button
          type="button"
          onClick={() => { if (confirmDiscard()) { clearDraft(BULK_DRAFT_KEY); onCancel(); } }}
          className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function PrefectsPage() {
  const [prefects, setPrefects] = useState<Prefect[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [filterYear, setFilterYear] = useState("");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const LIMIT = 50;

  // Re-open the mass panel when an unsaved draft survived a tab switch.
  useEffect(() => { if (hasDraft(BULK_DRAFT_KEY)) setShowBulk(true); }, []);

  useEffect(() => {
    fetch("/api/academic-years")
      .then((r) => r.json())
      .then((y) => {
        setYears(y);
        const current = y.find((yr: AcademicYear) => yr.isCurrent);
        if (current) setFilterYear(String(current.yearId));
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (filterYear) params.set("yearId", filterYear);
    const res = await fetch(`/api/prefects?${params}`);
    const data = await res.json();
    setPrefects(data.data ?? (Array.isArray(data) ? data : []));
    setTotal(data.total ?? 0);
    setLoading(false);
  }, [filterYear, page]);

  useEffect(() => { load(); }, [load]);

  async function handleRemove(p: Prefect) {
    if (!confirm(`Remove ${p.student.stName} as "${p.roleName}"?`)) return;
    setRemoving(p.id);
    setError(null);
    try {
      const res = await fetch(`/api/prefects/${p.id}`, { method: "PATCH" });
      if (!res.ok) { const d = await res.json(); setError(d.error ?? "Error"); return; }
      load();
    } catch { setError("Network error"); } finally { setRemoving(null); }
  }

  const selectCls =
    "border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-primary">Prefects</h1>
          <p className="text-xs text-neutral-text/50 mt-0.5">
            Assign and manage student prefect roles
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowBulk(true)}
            className="border border-primary/20 text-primary text-sm font-semibold px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors"
          >
            Mass Assign
          </button>
          <button
            onClick={() => setShowForm(true)}
            className="bg-accent text-primary text-sm font-semibold px-4 py-2 rounded-sm hover:bg-accent/90 transition-colors"
          >
            + Assign Prefect
          </button>
        </div>
      </div>

      {/* Inline mass-assign form */}
      {showBulk && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-4">Mass Assign Prefects</h2>
          <BulkPrefectForm
            years={years}
            onSaved={() => load()}
            onSuccess={() => { setShowBulk(false); load(); }}
            onCancel={() => setShowBulk(false)}
          />
        </div>
      )}

      {/* Inline assign form */}
      {showForm && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-4">New Prefect Assignment</h2>
          <AssignForm
            years={years}
            onSuccess={() => { setShowForm(false); load(); }}
            onCancel={() => setShowForm(false)}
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
        <span className="self-center text-xs text-neutral-text/50 ml-auto">
          {loading ? "Loading…" : `${total} active prefect${total !== 1 ? "s" : ""}`}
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
              <th className="text-left px-4 py-2.5">Role</th>
              <th className="text-left px-4 py-2.5">Scope</th>
              <th className="text-left px-4 py-2.5">Year</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <LoadingRows cols={7} rows={6} />
            ) : prefects.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState icon="🏅" title="No prefects assigned" description="Click '+ Assign Prefect' to add a prefect role." />
                </td>
              </tr>
            ) : (
              prefects.map((p) => (
                <tr key={p.id} className="border-t border-primary/10 hover:bg-primary/5 transition-colors">
                  <td className="px-4 py-2.5 font-medium text-primary">{p.student.stName}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{p.student.stAdmNo}</td>
                  <td className="px-4 py-2.5">{p.student.cClass} {p.student.stream}</td>
                  <td className="px-4 py-2.5">
                    <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-sm font-medium">
                      {p.roleName}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="text-xs bg-accent/15 text-primary px-2 py-0.5 rounded-sm">
                      {formatScope(p.scope)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-neutral-text/60 text-xs">{p.academicYear.label}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleRemove(p)}
                      disabled={removing === p.id}
                      className="text-xs text-red-600 underline hover:text-red-800 transition-colors disabled:opacity-40"
                    >
                      {removing === p.id ? "…" : "Remove"}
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
        ) : prefects.length === 0 ? (
          <EmptyState icon="🏅" title="No prefects assigned" description="Tap '+ Assign Prefect' to add a prefect role." />
        ) : (
          prefects.map((p) => (
            <div key={p.id} className="border border-primary/15 rounded-sm p-4">
              <div className="flex items-start justify-between mb-1">
                <div>
                  <p className="font-semibold text-primary text-sm">{p.student.stName}</p>
                  <p className="font-mono text-xs text-neutral-text/50">{p.student.stAdmNo}</p>
                </div>
                <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-sm font-medium shrink-0 ml-2">
                  {p.roleName}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-neutral-text/70 mt-2 mb-3">
                <span><span className="text-neutral-text/40">Class:</span> {p.student.cClass} {p.student.stream}</span>
                <span><span className="text-neutral-text/40">Scope:</span> {formatScope(p.scope)}</span>
                <span><span className="text-neutral-text/40">Year:</span> {p.academicYear.label}</span>
              </div>
              <button
                onClick={() => handleRemove(p)}
                disabled={removing === p.id}
                className="text-xs border border-red-200 text-red-600 px-3 py-1 rounded-sm hover:bg-red-50 transition-colors disabled:opacity-40"
              >
                {removing === p.id ? "Removing…" : "Remove"}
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
