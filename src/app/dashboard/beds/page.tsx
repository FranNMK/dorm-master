"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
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
import { planBulkBeds } from "@/lib/bed-plan";

interface Dorm { dormCode: string; dName: string }
interface Cube { cubeId: number; dormCode: string; location: string }
interface Bed {
  bedNo: string;
  dormCode: string;
  cubeId: number;
  bedStatus: "ok" | "needs_repair";
  isOccupied: boolean;
  dorm: { dName: string };
  cube: { location: string };
}

// ── Single-bed form (unchanged) ───────────────────────────────────────────

function BedForm({
  dorms,
  defaultValues,
  mode,
  onSuccess,
  onCancel,
}: {
  dorms: Dorm[];
  defaultValues?: Partial<Bed>;
  mode: "create" | "edit";
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [bedNo, setBedNo] = useState(defaultValues?.bedNo ?? "");
  const [dormCode, setDormCode] = useState(defaultValues?.dormCode ?? "");
  const [cubeId, setCubeId] = useState(defaultValues?.cubeId ? String(defaultValues.cubeId) : "");
  const [bedStatus, setBedStatus] = useState<"ok" | "needs_repair">(defaultValues?.bedStatus ?? "ok");
  const [cubes, setCubes] = useState<Cube[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dormCode) { setCubes([]); setCubeId(""); return; }
    fetch(`/api/cubes?dormCode=${dormCode}&limit=200`)
      .then((r) => r.json())
      .then((d) => setCubes(d.cubes ?? d))
      .catch(() => {});
  }, [dormCode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bedNo.trim() || !dormCode || !cubeId) { setError("bedNo, dorm, and cube are required"); return; }
    setSaving(true);
    try {
      const url = mode === "create" ? "/api/beds" : `/api/beds/${defaultValues?.bedNo}`;
      const res = await fetch(url, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bedNo: bedNo.trim(), dormCode, cubeId: Number(cubeId), bedStatus }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error"); return; }
      onSuccess();
    } catch { setError("Network error"); } finally { setSaving(false); }
  }

  const fieldCls = "w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Bed Number <span className="text-accent">*</span></label>
        <input value={bedNo} onChange={(e) => { setBedNo(e.target.value); setError(null); }}
          disabled={mode === "edit"} placeholder="e.g. BED-001"
          className={`${fieldCls} ${mode === "edit" ? "opacity-40 cursor-not-allowed" : ""}`} />
        {mode === "edit" && <p className="text-xs text-neutral-text/40 mt-1">Bed number cannot be changed after creation.</p>}
      </div>
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Dorm <span className="text-accent">*</span></label>
        <select value={dormCode} onChange={(e) => { setDormCode(e.target.value); setCubeId(""); setError(null); }}
          disabled={mode === "edit"} className={`${fieldCls} ${mode === "edit" ? "opacity-40" : ""}`}>
          <option value="">Select dorm…</option>
          {dorms.map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName} ({d.dormCode})</option>)}
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Cube <span className="text-accent">*</span></label>
        <select value={cubeId} onChange={(e) => { setCubeId(e.target.value); setError(null); }}
          disabled={!dormCode} className={`${fieldCls} ${!dormCode ? "opacity-40" : ""}`}>
          <option value="">{dormCode ? "Select cube…" : "Select a dorm first"}</option>
          {cubes.map((c) => <option key={c.cubeId} value={c.cubeId}>#{c.cubeId} — {c.location}</option>)}
        </select>
        {dormCode && cubes.length === 0 && (
          <p className="text-xs text-amber-600 mt-1">No cubes in this dorm yet. Add cubes first.</p>
        )}
      </div>
      <div>
        <label className="block text-sm font-medium text-neutral-text mb-1">Bed Status</label>
        <select value={bedStatus} onChange={(e) => setBedStatus(e.target.value as "ok" | "needs_repair")} className={fieldCls}>
          <option value="ok">OK</option>
          <option value="needs_repair">Needs Repair</option>
        </select>
      </div>
      {mode === "edit" && (
        <div className="border border-primary/10 bg-primary/5 rounded-sm px-3 py-2 text-xs text-neutral-text/60">
          <span className="font-medium">Occupied:</span>{" "}
          {defaultValues?.isOccupied ? "Yes — managed via Bed Allocation" : "No"}
          <span className="ml-2 text-neutral-text/40">(read-only)</span>
        </div>
      )}
      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving} className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Saving…" : mode === "create" ? "Add Bed" : "Save Changes"}
        </button>
        <button type="button" onClick={onCancel} className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">Cancel</button>
      </div>
    </form>
  );
}
// ── Mass-add beds form ─────────────────────────────────────────────────────

const MAX_BULK_ROWS = 10;
const BULK_DRAFT_KEY = "beds-bulk";

interface BulkBedRow {
  dormCode: string;
  cubeId: string;
  count: string;
  prefix: string;
  /** Once true the prefix is no longer auto-defaulted from the dorm name. */
  prefixEdited: boolean;
  singleOnly: boolean;
}
type BulkField = "dormCode" | "cubeId" | "count" | "prefix";
type BulkRowErrors = Record<number, Partial<Record<BulkField, string>>>;

const emptyRow = (): BulkBedRow => ({
  dormCode: "", cubeId: "", count: "", prefix: "", prefixEdited: false, singleOnly: false,
});

/** First 3 letters of the dorm name, uppercase. */
const defaultPrefix = (dName: string) => dName.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();

/** Only fields the user actually filled in count as dirty (an auto-filled prefix does not). */
const dirtyView = (r: BulkBedRow): Record<string, unknown> => ({
  dormCode: r.dormCode,
  cubeId: r.cubeId,
  count: r.count,
  prefix: r.prefixEdited ? r.prefix : "",
  singleOnly: r.singleOnly ? "1" : "",
});

function BulkBedForm({
  dorms,
  onSuccess,
  onCancel,
}: {
  dorms: Dorm[];
  onSuccess: (count: number) => void;
  onCancel: () => void;
}) {
  // Rows are restored if the user switched to another tab and came back.
  const [rows, setRows] = useState<BulkBedRow[]>(() => loadDraft<BulkBedRow[]>(BULK_DRAFT_KEY) ?? [emptyRow()]);
  const [rowErrors, setRowErrors] = useState<BulkRowErrors>({});
  const [cubesByDorm, setCubesByDorm] = useState<Record<string, Cube[]>>({});
  const [cubeCounts, setCubeCounts] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestedDorms = useRef(new Set<string>());
  const requestedCubes = useRef(new Set<number>());

  const dirty = isAnyRowDirty(rows.map(dirtyView));
  const confirmDiscard = useUnsavedChangesWarning(dirty);

  // Keep the draft in memory so leaving this tab does not lose the rows.
  useEffect(() => { saveDraft(BULK_DRAFT_KEY, rows, dirty); }, [rows, dirty]);

  // Load cubes for every dorm used by a row (also covers restored drafts).
  const dormKey = rows.map((r) => r.dormCode).join(",");
  useEffect(() => {
    for (const code of dormKey.split(",")) {
      if (!code || requestedDorms.current.has(code)) continue;
      requestedDorms.current.add(code);
      fetch(`/api/cubes?dormCode=${encodeURIComponent(code)}&limit=200`)
        .then((r) => r.json())
        .then((d) => setCubesByDorm((m) => ({ ...m, [code]: d.cubes ?? d })))
        .catch(() => { requestedDorms.current.delete(code); });
    }
  }, [dormKey]);

  // Existing bed count per selected cube, needed for the category preview.
  const cubeKey = rows.map((r) => r.cubeId).join(",");
  useEffect(() => {
    for (const raw of cubeKey.split(",")) {
      const id = Number(raw);
      if (!raw || !Number.isInteger(id) || requestedCubes.current.has(id)) continue;
      requestedCubes.current.add(id);
      fetch(`/api/beds?cubeId=${id}&limit=1`)
        .then((r) => r.json())
        .then((d) => setCubeCounts((m) => ({ ...m, [id]: d.total ?? 0 })))
        .catch(() => { requestedCubes.current.delete(id); });
    }
  }, [cubeKey]);

  function clearCellError(index: number, key: BulkField) {
    setRowErrors((errs) => {
      if (!errs[index]?.[key]) return errs;
      const next = { ...errs, [index]: { ...errs[index] } };
      delete next[index][key];
      return next;
    });
  }

  function patchRow(index: number, patch: Partial<BulkBedRow>) {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    setError(null);
  }

  function setDorm(index: number, dormCode: string) {
    const dorm = dorms.find((d) => d.dormCode === dormCode);
    setRows((rs) => rs.map((r, i) => {
      if (i !== index) return r;
      // Default the prefix from the dorm name until the user edits it.
      const prefix = r.prefixEdited ? r.prefix : dorm ? defaultPrefix(dorm.dName) : "";
      return { ...r, dormCode, cubeId: "", prefix };
    }));
    clearCellError(index, "dormCode");
    clearCellError(index, "cubeId");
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
    const errs: BulkRowErrors = {};
    rows.forEach((r, i) => {
      const rowErr: Partial<Record<BulkField, string>> = {};
      if (!r.dormCode) rowErr.dormCode = "Select a dorm";
      if (!r.cubeId) rowErr.cubeId = "Select a cube";
      const n = Number(r.count);
      if (!r.count.trim()) rowErr.count = "Required";
      else if (!Number.isInteger(n) || n < 1 || n > 200) rowErr.count = "1–200";
      if (!r.prefix.trim()) rowErr.prefix = "Required";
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
      const res = await fetch("/api/beds/bulk-multi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: rows.map((r) => ({
            dormCode: r.dormCode,
            cubeId: Number(r.cubeId),
            count: Number(r.count),
            prefix: r.prefix.trim(),
            singleOnly: r.singleOnly,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const mapped: BulkRowErrors = {};
        for (const re of (data.rowErrors ?? []) as { index: number; field: BulkField; message: string }[]) {
          mapped[re.index] = { ...mapped[re.index], [re.field]: re.message };
        }
        for (const issue of (data.issues ?? []) as { path: string; message: string }[]) {
          const m = /^rows\.(\d+)\.(\w+)$/.exec(issue.path);
          if (m) mapped[Number(m[1])] = { ...mapped[Number(m[1])], [m[2]]: issue.message };
        }
        setRowErrors(mapped);
        setError(`${data.error ?? "Error"}. Nothing was saved.`);
        return;
      }
      clearDraft(BULK_DRAFT_KEY);
      onSuccess(data.created);
    } catch { setError("Network error"); } finally { setSaving(false); }
  }

  // Live preview: same planner as the server (numbers assume no existing beds with the prefix).
  const preview = useMemo(() => {
    const usable = rows
      .map((r, index) => ({ r, index }))
      .filter(({ r }) => {
        const n = Number(r.count);
        return r.cubeId && r.prefix.trim() && Number.isInteger(n) && n >= 1 && n <= 200
          && cubeCounts[Number(r.cubeId)] !== undefined;
      });
    const plans = planBulkBeds(
      usable.map(({ r }) => ({
        cubeId: Number(r.cubeId), prefix: r.prefix, count: Number(r.count), singleOnly: r.singleOnly,
      })),
      cubeCounts,
      {},
    );
    return usable.map(({ index }, k) => {
      const beds = plans[k];
      const tally = (c: string) => beds.filter((b) => b.bedCategory === c).length;
      const range = beds.length > 1 ? `${beds[0].bedNo} … ${beds[beds.length - 1].bedNo}` : beds[0].bedNo;
      return {
        index,
        range,
        lower: tally("lower_odd"),
        upper: tally("upper_even"),
        single: tally("single"),
      };
    });
  }, [rows, cubeCounts]);

  const inputCls = (err?: string) =>
    `w-full border rounded-sm px-2 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${err ? "border-red-400" : "border-primary/20"}`;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[820px]">
          <thead>
            <tr className="text-left text-xs text-neutral-text/60">
              <th className="w-8 pb-1 font-medium">#</th>
              <th className="pb-1 pr-2 font-medium">Dorm<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium">Cube<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium w-24">No. of beds<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium w-28">Prefix<span className="text-accent ml-0.5">*</span></th>
              <th className="pb-1 pr-2 font-medium w-28">Single beds only</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const re = rowErrors[i] ?? {};
              const cubes = cubesByDorm[r.dormCode] ?? [];
              return (
                <tr key={i} className="align-top">
                  <td className="py-1 pr-2 text-xs text-neutral-text/50">{i + 1}</td>
                  <td className="py-1 pr-2">
                    <select value={r.dormCode} onChange={(e) => setDorm(i, e.target.value)}
                      aria-label={`dorm row ${i + 1}`} className={inputCls(re.dormCode)}>
                      <option value="">Select dorm…</option>
                      {dorms.map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName} ({d.dormCode})</option>)}
                    </select>
                    {re.dormCode && <p className="text-xs text-red-600 mt-0.5">{re.dormCode}</p>}
                  </td>
                  <td className="py-1 pr-2">
                    <select value={r.cubeId} onChange={(e) => { patchRow(i, { cubeId: e.target.value }); clearCellError(i, "cubeId"); }}
                      disabled={!r.dormCode} aria-label={`cube row ${i + 1}`}
                      className={`${inputCls(re.cubeId)} ${!r.dormCode ? "opacity-40" : ""}`}>
                      <option value="">{r.dormCode ? "Select cube…" : "Select a dorm first"}</option>
                      {cubes.map((c) => <option key={c.cubeId} value={c.cubeId}>#{c.cubeId} — {c.location}</option>)}
                    </select>
                    {r.dormCode && cubesByDorm[r.dormCode] && cubes.length === 0 && (
                      <p className="text-xs text-amber-600 mt-0.5">No cubes in this dorm yet.</p>
                    )}
                    {re.cubeId && <p className="text-xs text-red-600 mt-0.5">{re.cubeId}</p>}
                  </td>
                  <td className="py-1 pr-2">
                    <input type="number" min={1} max={200} value={r.count}
                      onChange={(e) => { patchRow(i, { count: e.target.value }); clearCellError(i, "count"); }}
                      aria-label={`count row ${i + 1}`} placeholder="10" className={inputCls(re.count)} />
                    {re.count && <p className="text-xs text-red-600 mt-0.5">{re.count}</p>}
                  </td>
                  <td className="py-1 pr-2">
                    <input value={r.prefix} maxLength={10}
                      onChange={(e) => { patchRow(i, { prefix: e.target.value, prefixEdited: true }); clearCellError(i, "prefix"); }}
                      aria-label={`prefix row ${i + 1}`} placeholder="SIM" className={inputCls(re.prefix)} />
                    {re.prefix && <p className="text-xs text-red-600 mt-0.5">{re.prefix}</p>}
                  </td>
                  <td className="py-1 pr-2">
                    <label className="flex items-center gap-1.5 py-1.5 text-xs">
                      <input type="checkbox" checked={r.singleOnly}
                        onChange={(e) => patchRow(i, { singleOnly: e.target.checked })}
                        aria-label={`single only row ${i + 1}`} />
                      Single only
                    </label>
                  </td>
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

      {/* Live preview */}
      {preview.length > 0 && (
        <div className="bg-primary/5 border border-primary/15 rounded-sm px-3 py-2 space-y-1">
          <p className="text-xs font-medium text-primary">Preview</p>
          {preview.map((p) => (
            <p key={p.index} className="text-xs text-neutral-text/80">
              <span className="text-neutral-text/50">Row {p.index + 1}:</span>{" "}
              <span className="font-mono">{p.range}</span>
              {" · "}{p.lower} lower, {p.upper} upper, {p.single} single
            </p>
          ))}
          <p className="text-xs text-neutral-text/40">
            Categories follow each cube&apos;s total after adding. Bed numbers continue after the highest existing number for the prefix.
          </p>
        </div>
      )}

      <div className="flex gap-3 pt-1">
        <button type="submit" disabled={saving} className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Saving…" : `Save ${rows.length} Row${rows.length !== 1 ? "s" : ""}`}
        </button>
        <button type="button" onClick={() => { if (confirmDiscard()) { clearDraft(BULK_DRAFT_KEY); onCancel(); } }} className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">Cancel</button>
      </div>
    </form>
  );
}



// ── Page ───────────────────────────────────────────────────────────────────

export default function BedsPage() {
  const router = useRouter();
  const [beds, setBeds] = useState<Bed[]>([]);
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterDorm, setFilterDorm] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterOccupied, setFilterOccupied] = useState("");
  const [panel, setPanel] = useState<{ mode: "create" | "edit" | "bulk"; bed?: Bed } | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (filterDorm) params.set("dormCode", filterDorm);
    if (filterStatus) params.set("status", filterStatus);
    if (filterOccupied) params.set("occupied", filterOccupied);
    const [bedsRes, dormsRes] = await Promise.all([
      fetch(`/api/beds?${params}`), fetch("/api/dorms?limit=200"),
    ]);
    const [bedsData, dormsData] = await Promise.all([bedsRes.json(), dormsRes.json()]);
    setBeds(bedsData.beds ?? bedsData);
    setTotal(bedsData.total ?? (bedsData.beds ?? bedsData).length);
    setDorms(dormsData.dorms ?? dormsData);
    setLoading(false);
  }, [filterDorm, filterStatus, filterOccupied, page]);

  useEffect(() => { load(); }, [load]);
  // Re-open the mass-add panel if the user left with unsaved rows.
  useEffect(() => { if (hasDraft(BULK_DRAFT_KEY)) setPanel({ mode: "bulk" }); }, []);



  const COLUMNS: Column<Bed>[] = [
    { key: "bedNo", label: "Bed No.", render: (b) => <span className="font-mono text-xs font-medium">{b.bedNo}</span> },
    { key: "dorm", label: "Dorm", render: (b) => <span className="font-medium text-primary">{b.dorm.dName}</span> },
    { key: "cube", label: "Cube", render: (b) => b.cube.location, mobileHide: true },
    {
      key: "status", label: "Status", render: (b) => (
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-sm uppercase ${b.bedStatus === "needs_repair" ? "bg-amber-100 text-amber-700" : "bg-primary/10 text-primary"}`}>
          {b.bedStatus === "needs_repair" ? "Needs Repair" : "OK"}
        </span>
      ),
    },
    {
      key: "occupied", label: "Occupied", render: (b) => (
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-sm ${b.isOccupied ? "bg-neutral-text/10 text-neutral-text/70" : "bg-primary/10 text-primary"}`}>
          {b.isOccupied ? "Yes" : "Free"}
        </span>
      ),
    },
    {
      key: "actions", label: "", render: (b) => (
        <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => setPanel({ mode: "edit", bed: b })}
            className="text-xs text-primary underline hover:text-accent transition-colors">Edit</button>
          <DeleteButton
            id={b.bedNo}
            endpoint={`/api/beds/${encodeURIComponent(b.bedNo)}`}
            label={b.bedNo}
            blockedIfOccupied={b.isOccupied}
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
          <h1 className="text-xl font-bold text-primary">Beds</h1>
          <p className="text-xs text-neutral-text/50 mt-0.5">Manage beds, repair status, and view occupancy</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => { if (!blockNavigationIfUnsaved()) router.push("/dashboard/dorms"); }} className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors">← Dorms</button>
          <button onClick={() => { if (!blockNavigationIfUnsaved()) router.push("/dashboard/cubes"); }} className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors">Cubes</button>
          <button
            onClick={() => { setPanel({ mode: "bulk" }); setSuccessMsg(null); }}
            className="bg-primary/10 text-primary text-sm font-semibold px-4 py-1.5 rounded-sm hover:bg-primary/20 transition-colors border border-primary/20"
          >
            ⚡ Mass Add Beds
          </button>
          <button onClick={() => { setPanel({ mode: "create" }); setSuccessMsg(null); }} className="bg-accent text-primary text-sm font-semibold px-4 py-1.5 rounded-sm hover:bg-accent/90 transition-colors">+ Add Bed</button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <select value={filterDorm} onChange={(e) => setFilterDorm(e.target.value)}
          className="border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <option value="">All Dorms</option>
          {dorms.map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName}</option>)}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
          className="border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <option value="">All Statuses</option>
          <option value="ok">OK</option>
          <option value="needs_repair">Needs Repair</option>
        </select>
        <select value={filterOccupied} onChange={(e) => setFilterOccupied(e.target.value)}
          className="border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <option value="">All Occupancy</option>
          <option value="false">Free</option>
          <option value="true">Occupied</option>
        </select>
        <span className="self-center text-xs text-neutral-text/50 ml-auto">{beds.length} bed{beds.length !== 1 ? "s" : ""}</span>
      </div>

      {/* Success banner */}
      {successMsg && (
        <div className="border border-green-300 bg-green-50 text-green-800 text-sm px-4 py-3 rounded-sm mb-4 flex items-center justify-between">
          <span>{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} className="text-green-600 hover:text-green-800 ml-4">✕</button>
        </div>
      )}

      {panel && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-4">
            {panel.mode === "bulk"
              ? "Mass Add Beds"
              : panel.mode === "create"
              ? "Add New Bed"
              : `Edit Bed ${panel.bed?.bedNo}`}
          </h2>

          {panel.mode === "bulk" ? (
            <BulkBedForm
              dorms={dorms}
              onSuccess={(n) => {
                setPanel(null);
                setSuccessMsg(`✓ ${n} bed${n !== 1 ? "s" : ""} created successfully`);
                load();
              }}
              onCancel={() => setPanel(null)}
            />
          ) : (
            <BedForm
              dorms={dorms}
              mode={panel.mode}
              defaultValues={panel.bed}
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
      <EntityTable columns={COLUMNS} rows={beds} rowKey={(b) => b.bedNo} loading={loading}
        emptyIcon="🛏️" emptyTitle="No beds yet" emptyDescription="Add beds after creating dorms and cubes." />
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

// ── Delete button with inline confirm ─────────────────────────────────────

function DeleteButton({
  endpoint,
  label,
  blockedIfOccupied,
  onDeleted,
}: {
  id: string; // kept in interface for call-site compatibility
  endpoint: string;
  label: string;
  blockedIfOccupied?: boolean;
  onDeleted: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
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

  if (blockedIfOccupied) {
    return (
      <span className="text-xs text-neutral-text/30 cursor-not-allowed" title="Unassign student before deleting">
        Delete
      </span>
    );
  }

  if (!confirm) {
    return (
      <button onClick={() => setConfirm(true)}
        className="text-xs text-red-600 hover:text-red-800 transition-colors">
        Delete
      </button>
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
        <div className="absolute bottom-full right-0 mb-1 z-10 bg-red-50 border border-red-300 text-red-700 text-xs px-3 py-2 rounded-sm w-64 shadow-sm">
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
