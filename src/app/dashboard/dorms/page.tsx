"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { EntityTable, type Column } from "@/components/ui/EntityTable";
import { Pagination } from "@/components/ui/Pagination";
import {
  isAnyRowDirty,
  useUnsavedChangesWarning,
  saveDraft,
  loadDraft,
  hasDraft,
  clearDraft,
  blockNavigationIfUnsaved,
} from "@/lib/unsaved-changes";

interface Dorm {
  dormCode: string;
  dName: string;
  patron: string;
  _count: { beds: number; cubes: number };
}

interface DormFormData {
  dormCode: string;
  dName: string;
  patron: string;
}

// ── Dorm Form ──────────────────────────────────────────────────────────────
function DormForm({
  defaultValues,
  mode,
  onSuccess,
  onCancel,
}: {
  defaultValues?: Partial<DormFormData>;
  mode: "create" | "edit";
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<DormFormData>({
    dormCode: defaultValues?.dormCode ?? "",
    dName: defaultValues?.dName ?? "",
    patron: defaultValues?.patron ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(key: keyof DormFormData, val: string) {
    setForm((f) => ({ ...f, [key]: val }));
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.dormCode.trim() || !form.dName.trim() || !form.patron.trim()) {
      setError("All fields are required");
      return;
    }
    setSaving(true);
    try {
      const url = mode === "create" ? "/api/dorms" : `/api/dorms/${defaultValues?.dormCode}`;
      const res = await fetch(url, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error"); return; }
      onSuccess();
    } catch { setError("Network error"); } finally { setSaving(false); }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}
      <FormRow label="Dorm Code" required>
        <input value={form.dormCode} onChange={(e) => set("dormCode", e.target.value)}
          disabled={mode === "edit"} placeholder="e.g. DORM_A"
          className={iCls(mode === "edit")} />
        {mode === "edit" && <p className="text-xs text-neutral-text/40 mt-1">Dorm code cannot be changed.</p>}
      </FormRow>
      <FormRow label="Dorm Name" required>
        <input value={form.dName} onChange={(e) => set("dName", e.target.value)}
          placeholder="e.g. Simba Dormitory" className={iCls()} />
      </FormRow>
      <FormRow label="Patron (teacher name)" required>
        <input value={form.patron} onChange={(e) => set("patron", e.target.value)}
          placeholder="e.g. Mr. Kamau" className={iCls()} />
      </FormRow>
      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving} className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Saving…" : mode === "create" ? "Add Dorm" : "Save Changes"}
        </button>
        <button type="button" onClick={onCancel} className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">Cancel</button>
      </div>
    </form>
  );
}

// ── Bulk Dorm Form ─────────────────────────────────────────────────────────
const MAX_BULK_ROWS = 8;

interface BulkDormRow {
  dormCode: string;
  dName: string;
  patron: string;
  capacity: string;
}

const emptyRow = (): BulkDormRow => ({ dormCode: "", dName: "", patron: "", capacity: "" });
const BULK_DRAFT_KEY = "dorms-bulk";

function BulkDormForm({ onSuccess, onCancel }: { onSuccess: () => void; onCancel: () => void }) {
  // Rows are restored if the user switched to another tab and came back.
  const [rows, setRows] = useState<BulkDormRow[]>(() => loadDraft<BulkDormRow[]>(BULK_DRAFT_KEY) ?? [emptyRow()]);
  const [rowErrors, setRowErrors] = useState<Record<number, Partial<Record<keyof BulkDormRow, string>>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = isAnyRowDirty(rows as unknown as Record<string, unknown>[]);
  const confirmDiscard = useUnsavedChangesWarning(dirty);

  // Keep the draft in memory so leaving this tab does not lose the rows.
  useEffect(() => { saveDraft(BULK_DRAFT_KEY, rows, dirty); }, [rows, dirty]);

  function setCell(index: number, key: keyof BulkDormRow, val: string) {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, [key]: val } : r)));
    setRowErrors((errs) => {
      if (!errs[index]?.[key]) return errs;
      const next = { ...errs, [index]: { ...errs[index] } };
      delete next[index][key];
      return next;
    });
    setError(null);
  }

  function addRow() {
    setRows((rs) => (rs.length < MAX_BULK_ROWS ? [...rs, emptyRow()] : rs));
  }

  function removeRow(index: number) {
    setRows((rs) => (rs.length > 1 ? rs.filter((_, i) => i !== index) : rs));
    setRowErrors({});
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<number, Partial<Record<keyof BulkDormRow, string>>> = {};
    const seen = new Map<string, number>();
    rows.forEach((r, i) => {
      const rowErr: Partial<Record<keyof BulkDormRow, string>> = {};
      if (!r.dormCode.trim()) rowErr.dormCode = "Required";
      if (!r.dName.trim()) rowErr.dName = "Required";
      if (!r.patron.trim()) rowErr.patron = "Required";
      if (r.capacity.trim() && !/^\d+$/.test(r.capacity.trim())) rowErr.capacity = "Whole number";
      const code = r.dormCode.trim().toUpperCase();
      if (code) {
        if (seen.has(code)) rowErr.dormCode = "Duplicate in form";
        else seen.set(code, i);
      }
      if (Object.keys(rowErr).length) errs[i] = rowErr;
    });
    if (Object.keys(errs).length) {
      setRowErrors(errs);
      setError("Fix the highlighted rows. Nothing was saved.");
      return;
    }

    setSaving(true);
    setRowErrors({});
    try {
      const res = await fetch("/api/dorms/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dorms: rows.map((r) => ({
            dormCode: r.dormCode,
            dName: r.dName,
            patron: r.patron,
            capacity: r.capacity.trim() ? Number(r.capacity) : 0,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const mapped: Record<number, Partial<Record<keyof BulkDormRow, string>>> = {};
        for (const re of (data.rowErrors ?? []) as { index: number; field: keyof BulkDormRow; message: string }[]) {
          mapped[re.index] = { ...mapped[re.index], [re.field]: re.message };
        }
        for (const issue of (data.issues ?? []) as { path: string; message: string }[]) {
          const m = /^dorms\.(\d+)\.(\w+)$/.exec(issue.path);
          if (m) mapped[Number(m[1])] = { ...mapped[Number(m[1])], [m[2]]: issue.message };
        }
        setRowErrors(mapped);
        setError(`${data.error ?? "Error"}. Nothing was saved.`);
        return;
      }
      clearDraft(BULK_DRAFT_KEY);
      onSuccess();
    } catch { setError("Network error"); } finally { setSaving(false); }
  }

  const inputCls = (err?: string) =>
    `${iCls()} ${err ? "border-red-400" : ""}`;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="text-left text-xs text-neutral-text/60">
              <th className="w-8 pb-1 font-medium">#</th>
              <th className="pb-1 pr-2 font-medium">Dorm Code<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium">Dorm Name<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium">Patron<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium w-24">Capacity</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const re = rowErrors[i] ?? {};
              return (
                <tr key={i} className="align-top">
                  <td className="py-1 pr-2 text-xs text-neutral-text/50">{i + 1}</td>
                  {(["dormCode", "dName", "patron", "capacity"] as const).map((key) => (
                    <td key={key} className="py-1 pr-2">
                      <input
                        value={r[key]}
                        onChange={(e) => setCell(i, key, e.target.value)}
                        inputMode={key === "capacity" ? "numeric" : undefined}
                        aria-label={`${key} row ${i + 1}`}
                        placeholder={{ dormCode: "DORM_A", dName: "Simba Dormitory", patron: "Mr. Kamau", capacity: "0" }[key]}
                        className={inputCls(re[key])}
                      />
                      {re[key] && <p className="text-xs text-red-600 mt-0.5">{re[key]}</p>}
                    </td>
                  ))}
                  <td className="py-1">
                    <button type="button" onClick={() => removeRow(i)} disabled={rows.length <= 1}
                      aria-label={`Remove row ${i + 1}`}
                      className="text-red-600 hover:text-red-800 disabled:opacity-30 disabled:cursor-not-allowed px-1.5 py-1">✕</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={addRow} disabled={rows.length >= MAX_BULK_ROWS}
          className="text-sm border border-primary/20 text-primary px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">+ Add row</button>
        <span className="text-xs text-neutral-text/50">{rows.length} of {MAX_BULK_ROWS} rows</span>
      </div>
      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving} className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Saving…" : `Save ${rows.length} Dorm${rows.length !== 1 ? "s" : ""}`}
        </button>
        <button type="button" onClick={() => { if (confirmDiscard()) { clearDraft(BULK_DRAFT_KEY); onCancel(); } }} className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">Cancel</button>
      </div>
    </form>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function DormsPage() {
  const router = useRouter();
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [loading, setLoading] = useState(true);
  const [panel, setPanel] = useState<{ mode: "create" | "edit" | "bulk"; dorm?: Dorm } | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    const res = await fetch(`/api/dorms?${params}`);
    const data = await res.json();
    setDorms(data.dorms ?? data);
    setTotal(data.total ?? (data.dorms ?? data).length);
    setLoading(false);
  }, [page]);

  useEffect(() => { load(); }, [load]);

  // Re-open the mass-add panel if the user left with unsaved rows.
  useEffect(() => { if (hasDraft(BULK_DRAFT_KEY)) setPanel({ mode: "bulk" }); }, []);

  const COLUMNS: Column<Dorm>[] = [
    { key: "dormCode", label: "Code", render: (d) => <span className="font-mono text-xs">{d.dormCode}</span> },
    { key: "dName", label: "Name", render: (d) => <span className="font-medium text-primary">{d.dName}</span> },
    { key: "patron", label: "Patron", render: (d) => d.patron },
    { key: "cubes", label: "Cubes", render: (d) => d._count.cubes, mobileHide: true },
    { key: "beds", label: "Beds", render: (d) => d._count.beds, mobileHide: false },
    {
      key: "actions", label: "", render: (d) => (
        <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => setPanel({ mode: "edit", dorm: d })}
            className="text-xs text-primary underline hover:text-accent transition-colors">Edit</button>
          <DeleteButton
            endpoint={`/api/dorms/${d.dormCode}`}
            label={d.dName}
            cubeCount={d._count.cubes}
            bedCount={d._count.beds}
            onDeleted={load}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-primary">Dormitories</h1>
          <p className="text-xs text-neutral-text/50 mt-0.5">Manage dorm buildings and patrons</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { if (!blockNavigationIfUnsaved()) router.push("/dashboard/cubes"); }} className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors">Cubes →</button>
          <button onClick={() => { if (!blockNavigationIfUnsaved()) router.push("/dashboard/beds"); }} className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors">Beds →</button>
          <button onClick={() => setPanel({ mode: "bulk" })} className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors">Mass Add</button>
          <button onClick={() => setPanel({ mode: "create" })} className="bg-accent text-primary text-sm font-semibold px-4 py-1.5 rounded-sm hover:bg-accent/90 transition-colors">+ Add Dorm</button>
        </div>
      </div>

      {panel && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-4">
            {panel.mode === "bulk" ? "Mass Add Dorms" : panel.mode === "create" ? "Add New Dorm" : `Edit — ${panel.dorm?.dName}`}
          </h2>
          {panel.mode === "bulk" ? (
            <BulkDormForm
              onSuccess={() => { setPanel(null); load(); }}
              onCancel={() => setPanel(null)}
            />
          ) : (
            <DormForm
              mode={panel.mode}
              defaultValues={panel.dorm ? { dormCode: panel.dorm.dormCode, dName: panel.dorm.dName, patron: panel.dorm.patron } : undefined}
              onSuccess={() => { setPanel(null); load(); }}
              onCancel={() => setPanel(null)}
            />
          )}
        </div>
      )}

      <Pagination
        page={page}
        totalPages={Math.ceil(total / LIMIT)}
        total={total}
        limit={LIMIT}
        onPage={(p) => { setPage(p); window.scrollTo(0, 0); }}
      />
      <EntityTable columns={COLUMNS} rows={dorms} rowKey={(d) => d.dormCode} loading={loading}
        emptyIcon="🏠" emptyTitle="No dormitories yet" emptyDescription="Add your first dorm to get started." />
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

function FormRow({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-neutral-text mb-1">
        {label}{required && <span className="text-accent ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}
function iCls(disabled = false) {
  return `w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm text-neutral-text bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${disabled ? "opacity-40 cursor-not-allowed" : ""}`;
}

// ── Delete button with inline confirm ─────────────────────────────────────

function DeleteButton({
  endpoint,
  label,
  cubeCount,
  bedCount,
  onDeleted,
}: {
  endpoint: string;
  label: string;
  cubeCount?: number;
  bedCount?: number;
  onDeleted: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!confirm) return;
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setConfirm(false); setError(null);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [confirm]);

  const hasLinked = (cubeCount ?? 0) > 0 || (bedCount ?? 0) > 0;

  if (hasLinked) {
    const parts = [];
    if (cubeCount) parts.push(`${cubeCount} cube${cubeCount !== 1 ? "s" : ""}`);
    if (bedCount) parts.push(`${bedCount} bed${bedCount !== 1 ? "s" : ""}`);
    return (
      <span className="text-xs text-neutral-text/30 cursor-not-allowed"
        title={`Delete the ${parts.join(" and ")} in this dorm first`}>
        Delete
      </span>
    );
  }

  if (!confirm) {
    return (
      <button onClick={() => setConfirm(true)}
        className="text-xs text-red-600 hover:text-red-800 transition-colors">Delete</button>
    );
  }

  async function doDelete() {
    setDeleting(true); setError(null);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Delete failed"); setDeleting(false); return; }
      onDeleted();
    } catch { setError("Network error"); } finally { setDeleting(false); }
  }

  return (
    <div ref={ref} className="relative">
      {error && (
        <div className="absolute bottom-full right-0 mb-1 z-10 bg-red-50 border border-red-300 text-red-700 text-xs px-3 py-2 rounded-sm w-72 shadow-sm">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-red-400 hover:text-red-600">✕</button>
        </div>
      )}
      <div className="flex items-center gap-1.5 bg-red-50 border border-red-300 rounded-sm px-2 py-0.5">
        <span className="text-xs text-red-700 font-medium whitespace-nowrap">Delete {label}?</span>
        <button onClick={doDelete} disabled={deleting}
          className="text-xs bg-red-600 text-white px-1.5 py-0.5 rounded-sm hover:bg-red-700 transition-colors disabled:opacity-50">
          {deleting ? "…" : "Yes"}
        </button>
        <button onClick={() => { setConfirm(false); setError(null); }}
          className="text-xs text-red-600 hover:text-red-800">No</button>
      </div>
    </div>
  );
}
