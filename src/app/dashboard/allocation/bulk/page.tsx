"use client";

/**
 * /dashboard/allocation/bulk
 *
 * Bulk Allocation Wizard (FR-14, FR-16, FR-17, FR-18).
 *
 * Step 1 — Config: class, year, primary category, dorms.
 * Step 2 — Preview: table of proposed assignments + violations + unplaced.
 *           Row-swap: select 2 rows → "Swap Beds" exchanges their bed assignments
 *           client-side and re-evaluates FR-17 violations immediately.
 * Step 3 — Confirm: POST /api/allocation/bulk/commit.
 */

import { useState, useEffect } from "react";
import Link from "next/link";
import { bedSuffix } from "@/lib/allocator";

// ── Types ──────────────────────────────────────────────────────────────────

interface AllocatedPair {
  stAdmNo: string;
  stName: string;
  stream: string;
  bedNo: string;
  dormCode: string;
  category: string;
  isFallback: boolean;
}

interface StreamViolation {
  stAdmNo: string;
  conflictWithAdmNo: string;
  bedNo: string;
  conflictBedNo: string;
  dormCode: string;
  reason: string;
}

interface PreviewResult {
  seed: number;
  allocated: AllocatedPair[];
  flaggedStreamViolations: StreamViolation[];
  unplaced: Array<{ stAdmNo: string; stName: string; reason: string }>;
  message?: string;
}

interface Dorm { dormCode: string; dName: string }
interface AcademicYear { yearId: number; label: string; isCurrent: boolean }

const CLASS_OPTIONS = ["F3", "F4", "G10", "G11", "G12"];
const CATEGORY_OPTIONS = [
  { value: "lower_odd", label: "Lower / Odd" },
  { value: "upper_even", label: "Upper / Even" },
];
const CATEGORY_LABEL: Record<string, string> = {
  lower_odd: "Lower/Odd",
  upper_even: "Upper/Even",
  single: "Single",
};

// ── Re-evaluate FR-17 violations client-side ───────────────────────────────

function detectViolations(pairs: AllocatedPair[]): StreamViolation[] {
  const byDorm = new Map<string, AllocatedPair[]>();
  for (const p of pairs) {
    if (!byDorm.has(p.dormCode)) byDorm.set(p.dormCode, []);
    byDorm.get(p.dormCode)!.push(p);
  }

  const violations: StreamViolation[] = [];
  for (const dormPairs of Array.from(byDorm.values())) {
    for (let a = 0; a < dormPairs.length; a++) {
      for (let b = a + 1; b < dormPairs.length; b++) {
        const pa = dormPairs[a];
        const pb = dormPairs[b];
        if (pa.stream !== pb.stream) continue;
        if (Math.abs(bedSuffix(pa.bedNo) - bedSuffix(pb.bedNo)) >= 3) continue;
        violations.push({
          stAdmNo: pa.stAdmNo,
          conflictWithAdmNo: pb.stAdmNo,
          bedNo: pa.bedNo,
          conflictBedNo: pb.bedNo,
          dormCode: pa.dormCode,
          reason: `Same stream (${pa.stream}), beds ${pa.bedNo} and ${pb.bedNo} are fewer than 3 apart`,
        });
      }
    }
  }
  return violations;
}

// ── Main Component ─────────────────────────────────────────────────────────

export default function BulkAllocatePage() {
  // Config state
  const [classCode, setClassCode] = useState("");
  const [yearId, setYearId] = useState<number | "">("");
  const [primaryCategory, setPrimaryCategory] = useState("lower_odd");
  const [selectedDorms, setSelectedDorms] = useState<string[]>([]);

  // Reference data
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);

  // Preview state
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Row-swap state
  const [swapSelection, setSwapSelection] = useState<string[]>([]); // stAdmNos

  // Commit state
  const [committing, setCommitting] = useState(false);
  const [commitResult, setCommitResult] = useState<{ committed: number; conflicts: string[] } | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);

  // Load reference data
  useEffect(() => {
    Promise.all([
      fetch("/api/dorms?limit=200").then((r) => r.json()),
      fetch("/api/academic-years").then((r) => r.json()),
    ]).then(([d, y]) => {
      setDorms(d.dorms ?? d);
      const yearList: AcademicYear[] = Array.isArray(y) ? y : [];
      setYears(yearList);
      const current = yearList.find((yr) => yr.isCurrent);
      if (current) setYearId(current.yearId);
    }).catch(() => {});
  }, []);

  function toggleDorm(dormCode: string) {
    setSelectedDorms((prev) =>
      prev.includes(dormCode) ? prev.filter((d) => d !== dormCode) : [...prev, dormCode]
    );
  }

  async function handlePreview(seed?: number) {
    if (!classCode || !yearId) {
      setPreviewError("Class and Academic Year are required.");
      return;
    }
    setPreviewing(true);
    setPreviewError(null);
    setPreview(null);
    setSwapSelection([]);
    setCommitResult(null);
    setCommitError(null);

    try {
      const res = await fetch("/api/allocation/bulk/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classCode,
          yearId,
          primaryCategory,
          dormCodes: selectedDorms.length > 0 ? selectedDorms : undefined,
          seed,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setPreviewError(data.error ?? "Preview failed"); return; }
      setPreview(data);
    } catch { setPreviewError("Network error"); } finally { setPreviewing(false); }
  }

  function handleSwap() {
    if (swapSelection.length !== 2 || !preview) return;
    const [aAdmNo, bAdmNo] = swapSelection;
    const newAllocated = preview.allocated.map((p) => ({ ...p }));
    const ia = newAllocated.findIndex((p) => p.stAdmNo === aAdmNo);
    const ib = newAllocated.findIndex((p) => p.stAdmNo === bAdmNo);
    if (ia === -1 || ib === -1) return;

    // Swap bed assignments only
    const tmpBedNo = newAllocated[ia].bedNo;
    const tmpDormCode = newAllocated[ia].dormCode;
    const tmpCategory = newAllocated[ia].category;
    const tmpFallback = newAllocated[ia].isFallback;

    newAllocated[ia].bedNo = newAllocated[ib].bedNo;
    newAllocated[ia].dormCode = newAllocated[ib].dormCode;
    newAllocated[ia].category = newAllocated[ib].category;
    newAllocated[ia].isFallback = newAllocated[ib].isFallback;

    newAllocated[ib].bedNo = tmpBedNo;
    newAllocated[ib].dormCode = tmpDormCode;
    newAllocated[ib].category = tmpCategory;
    newAllocated[ib].isFallback = tmpFallback;

    const newViolations = detectViolations(newAllocated);
    setPreview({ ...preview, allocated: newAllocated, flaggedStreamViolations: newViolations });
    setSwapSelection([]);
  }

  async function handleCommit() {
    if (!preview || !yearId) return;
    if (!confirm(`Confirm allocation of ${preview.allocated.length} student${preview.allocated.length !== 1 ? "s" : ""}? This cannot be undone.`)) return;
    setCommitting(true);
    setCommitError(null);

    try {
      const res = await fetch("/api/allocation/bulk/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocated: preview.allocated,
          yearId,
          seed: preview.seed,
          classCode,
          primaryCategory,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setCommitError(data.error ?? "Commit failed"); return; }
      setCommitResult(data);
      setPreview(null);
    } catch { setCommitError("Network error"); } finally { setCommitting(false); }
  }

  const fieldCls = "w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <div className="max-w-5xl mx-auto">
      {/* Breadcrumb */}
      <nav className="text-xs text-neutral-text/50 mb-4">
        <Link href="/dashboard/allocation" className="hover:text-accent transition-colors">Bed Allocation</Link>
        {" / "}
        <span>Bulk Allocate</span>
      </nav>

      <h1 className="text-xl font-bold text-primary mb-1">Bulk Allocation</h1>
      <p className="text-xs text-neutral-text/50 mb-6">
        Randomly assign all unallocated students in a class to vacant beds. Preview first, then confirm.
      </p>

      {/* ── Commit success banner ── */}
      {commitResult && (
        <div className="border border-green-300 bg-green-50 text-green-800 text-sm px-4 py-4 rounded-sm mb-6">
          <p className="font-semibold mb-1">✓ {commitResult.committed} student{commitResult.committed !== 1 ? "s" : ""} successfully allocated and saved.</p>
          {commitResult.conflicts.length > 0 && (
            <div className="mt-2">
              <p className="font-medium text-amber-700 mb-1">{commitResult.conflicts.length} conflict{commitResult.conflicts.length !== 1 ? "s" : ""} (beds taken between preview and commit):</p>
              <ul className="list-disc list-inside text-xs text-amber-700 space-y-0.5">
                {commitResult.conflicts.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
            </div>
          )}
          <Link href="/dashboard/allocation"
            className="inline-block mt-3 text-xs text-primary underline hover:text-accent transition-colors">
            ← Back to allocation list
          </Link>
        </div>
      )}

      {/* ── Config Panel ── */}
      <div className="border border-primary/15 rounded-sm p-5 mb-6 bg-primary/5">
        <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-4">Step 1 — Configure Allocation</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
          {/* Class */}
          <div>
            <label className="block text-sm font-medium text-neutral-text mb-1">Class <span className="text-accent">*</span></label>
            <select value={classCode} onChange={(e) => setClassCode(e.target.value)} className={fieldCls}>
              <option value="">Select class…</option>
              {CLASS_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Academic Year */}
          <div>
            <label className="block text-sm font-medium text-neutral-text mb-1">Academic Year <span className="text-accent">*</span></label>
            <select value={yearId} onChange={(e) => setYearId(Number(e.target.value) || "")} className={fieldCls}>
              <option value="">Select year…</option>
              {years.map((y) => <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>)}
            </select>
          </div>

          {/* Primary Category */}
          <div>
            <label className="block text-sm font-medium text-neutral-text mb-1">Primary Bed Category <span className="text-accent">*</span></label>
            <select value={primaryCategory} onChange={(e) => setPrimaryCategory(e.target.value)} className={fieldCls}>
              {CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <p className="text-xs text-neutral-text/40 mt-1">If exhausted, falls back to the other category (FR-16).</p>
          </div>
        </div>

        {/* Dorm filter */}
        <div className="mb-4">
          <label className="block text-sm font-medium text-neutral-text mb-2">Limit to Dorms (optional — leave unselected for all dorms)</label>
          <div className="flex flex-wrap gap-2">
            {dorms.map((d) => (
              <label key={d.dormCode} className="flex items-center gap-1.5 text-sm cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={selectedDorms.includes(d.dormCode)}
                  onChange={() => toggleDorm(d.dormCode)}
                  className="w-3.5 h-3.5 accent-accent"
                />
                {d.dName}
              </label>
            ))}
          </div>
        </div>

        {previewError && (
          <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-3 py-2 rounded-sm mb-3">{previewError}</div>
        )}

        <button
          onClick={() => handlePreview()}
          disabled={previewing || !classCode || !yearId}
          className="bg-accent text-primary text-sm font-semibold px-5 py-2 rounded-sm hover:bg-accent/90 transition-colors disabled:opacity-50">
          {previewing ? "Generating preview…" : "Preview Allocation"}
        </button>
      </div>

      {/* ── Preview Panel ── */}
      {preview && (
        <div>
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <p className="text-xs font-semibold text-primary uppercase tracking-wide">
              Step 2 — Review Proposed Allocation
              <span className="ml-2 font-normal text-neutral-text/50 normal-case">
                Seed: {preview.seed}
              </span>
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => handlePreview(Math.floor(Math.random() * 2 ** 31))}
                disabled={previewing}
                className="text-xs border border-primary/20 text-primary px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40">
                {previewing ? "…" : "Re-roll"}
              </button>
              {swapSelection.length === 2 && (
                <button
                  onClick={handleSwap}
                  className="text-xs bg-primary text-neutral px-3 py-1.5 rounded-sm hover:bg-primary/90 transition-colors">
                  Swap Beds ({swapSelection[0]} ↔ {swapSelection[1]})
                </button>
              )}
              {swapSelection.length > 0 && swapSelection.length < 2 && (
                <span className="text-xs text-neutral-text/50 self-center">Select one more row to swap</span>
              )}
            </div>
          </div>

          {/* Summary chips */}
          <div className="flex flex-wrap gap-2 mb-4 text-xs">
            <span className="bg-primary/10 text-primary px-2 py-1 rounded-sm font-medium">
              {preview.allocated.length} allocated
            </span>
            {preview.allocated.filter((p) => p.isFallback).length > 0 && (
              <span className="bg-amber-100 text-amber-700 px-2 py-1 rounded-sm font-medium">
                {preview.allocated.filter((p) => p.isFallback).length} fallback
              </span>
            )}
            {preview.flaggedStreamViolations.length > 0 && (
              <span className="bg-red-100 text-red-700 px-2 py-1 rounded-sm font-medium">
                {preview.flaggedStreamViolations.length} stream violation{preview.flaggedStreamViolations.length !== 1 ? "s" : ""}
              </span>
            )}
            {preview.unplaced.length > 0 && (
              <span className="bg-neutral border border-primary/15 text-neutral-text/60 px-2 py-1 rounded-sm font-medium">
                {preview.unplaced.length} unplaced
              </span>
            )}
          </div>

          {/* Allocated table */}
          {preview.allocated.length > 0 && (
            <div className="border border-primary/15 rounded-sm overflow-hidden mb-4">
              {/* Desktop */}
              <table className="hidden md:table w-full text-sm">
                <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
                  <tr>
                    <th className="text-left px-4 py-2.5 w-8"></th>
                    <th className="text-left px-4 py-2.5">Student</th>
                    <th className="text-left px-4 py-2.5">Adm No.</th>
                    <th className="text-left px-4 py-2.5">Stream</th>
                    <th className="text-left px-4 py-2.5">Bed</th>
                    <th className="text-left px-4 py-2.5">Dorm</th>
                    <th className="text-left px-4 py-2.5">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.allocated.map((p) => {
                    const isSelected = swapSelection.includes(p.stAdmNo);
                    const hasViolation = preview.flaggedStreamViolations.some(
                      (v) => v.stAdmNo === p.stAdmNo || v.conflictWithAdmNo === p.stAdmNo
                    );
                    return (
                      <tr
                        key={p.stAdmNo}
                        className={`border-t border-primary/10 transition-colors cursor-pointer
                          ${isSelected ? "bg-accent/15" : hasViolation ? "bg-red-50 hover:bg-red-100" : "hover:bg-primary/5"}`}
                        onClick={() => {
                          setSwapSelection((prev) =>
                            prev.includes(p.stAdmNo)
                              ? prev.filter((x) => x !== p.stAdmNo)
                              : prev.length < 2 ? [...prev, p.stAdmNo] : prev
                          );
                        }}
                      >
                        <td className="px-4 py-2.5">
                          <input type="checkbox" readOnly checked={isSelected} className="w-3.5 h-3.5 accent-accent" />
                        </td>
                        <td className="px-4 py-2.5 font-medium text-primary">{p.stName}</td>
                        <td className="px-4 py-2.5 font-mono text-xs">{p.stAdmNo}</td>
                        <td className="px-4 py-2.5">{p.stream}</td>
                        <td className="px-4 py-2.5 font-mono text-xs">{p.bedNo}</td>
                        <td className="px-4 py-2.5 text-neutral-text/70">{p.dormCode}</td>
                        <td className="px-4 py-2.5 text-xs">
                          <span className={p.isFallback ? "text-amber-600 font-medium" : "text-neutral-text/60"}>
                            {CATEGORY_LABEL[p.category] ?? p.category}
                            {p.isFallback && " (fallback)"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-primary/10">
                {preview.allocated.map((p) => {
                  const isSelected = swapSelection.includes(p.stAdmNo);
                  const hasViolation = preview.flaggedStreamViolations.some(
                    (v) => v.stAdmNo === p.stAdmNo || v.conflictWithAdmNo === p.stAdmNo
                  );
                  return (
                    <div
                      key={p.stAdmNo}
                      onClick={() => setSwapSelection((prev) =>
                        prev.includes(p.stAdmNo) ? prev.filter((x) => x !== p.stAdmNo) : prev.length < 2 ? [...prev, p.stAdmNo] : prev
                      )}
                      className={`p-3 cursor-pointer ${isSelected ? "bg-accent/15" : hasViolation ? "bg-red-50" : "hover:bg-primary/5"}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-primary text-sm">{p.stName}</span>
                        <input type="checkbox" readOnly checked={isSelected} className="w-3.5 h-3.5 accent-accent" />
                      </div>
                      <div className="text-xs text-neutral-text/60 mt-1 space-y-0.5">
                        <span className="font-mono mr-3">{p.stAdmNo}</span>
                        <span>Stream: {p.stream}</span>
                        <span className="ml-3">Bed: {p.bedNo}</span>
                        <span className="ml-3">
                          {CATEGORY_LABEL[p.category] ?? p.category}
                          {p.isFallback && <span className="text-amber-600 ml-1">(fallback)</span>}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stream violations */}
          {preview.flaggedStreamViolations.length > 0 && (
            <div className="border border-red-200 bg-red-50 rounded-sm p-4 mb-4">
              <p className="text-xs font-semibold text-red-700 uppercase tracking-wide mb-2">
                ⚠ Stream Separation Violations ({preview.flaggedStreamViolations.length})
              </p>
              <p className="text-xs text-red-600 mb-2">
                The following pairs are in the same stream and their beds are fewer than 3 apart.
                Select two rows in the table above and click &ldquo;Swap Beds&rdquo; to resolve manually.
              </p>
              <ul className="space-y-1">
                {preview.flaggedStreamViolations.map((v, i) => (
                  <li key={i} className="text-xs text-red-700">
                    <span className="font-mono">{v.stAdmNo}</span> (bed {v.bedNo}) ↔{" "}
                    <span className="font-mono">{v.conflictWithAdmNo}</span> (bed {v.conflictBedNo}) — {v.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Unplaced */}
          {preview.unplaced.length > 0 && (
            <div className="border border-primary/15 rounded-sm p-4 mb-4">
              <p className="text-xs font-semibold text-neutral-text/70 uppercase tracking-wide mb-2">
                Unplaced Students ({preview.unplaced.length})
              </p>
              <p className="text-xs text-neutral-text/50 mb-2">
                No vacant beds found in the selected dorms. Consider freeing up beds or expanding the dorm selection.
              </p>
              <ul className="space-y-1">
                {preview.unplaced.map((u) => (
                  <li key={u.stAdmNo} className="text-xs text-neutral-text/70">
                    <span className="font-mono">{u.stAdmNo}</span> — {u.stName}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview.message && (
            <div className="border border-primary/15 rounded-sm px-4 py-3 mb-4 text-sm text-neutral-text/60">
              {preview.message}
            </div>
          )}

          {/* Commit / Cancel */}
          {commitError && (
            <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">{commitError}</div>
          )}

          {preview.allocated.length > 0 && (
            <div className="flex gap-3">
              <button
                onClick={handleCommit}
                disabled={committing}
                className="bg-primary text-neutral text-sm font-semibold px-6 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
                {committing ? "Saving…" : `Confirm — Assign ${preview.allocated.length} student${preview.allocated.length !== 1 ? "s" : ""}`}
              </button>
              <Link
                href="/dashboard/allocation"
                className="text-sm border border-primary/15 px-4 py-2 rounded-sm hover:bg-primary/5 transition-colors">
                Cancel
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
