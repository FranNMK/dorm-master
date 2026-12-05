"use client";

import { useState, useEffect, useCallback } from "react";
import { EmptyState, LoadingRows } from "@/components/ui/EmptyState";

interface CleaningArea {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}

interface CleaningGroup {
  id: number;
  areaId: number;
  yearId: number;
  groupName: string;
  headcount: number;
  supervisorAdmNo: string;
  condition: string;
  conditionValue: string | null;
  isActive: boolean;
  area: { name: string };
  supervisor: { stAdmNo: string; stName: string; cClass: string; stream: string };
  academicYear: { label: string };
  _count: { cleanerAssignments: number };
}

interface AcademicYear { yearId: number; label: string; isCurrent: boolean }
interface Prefect {
  id: number;
  stAdmNo: string;
  roleName: string;
  student: { stAdmNo: string; stName: string; cClass: string; stream: string };
}
interface Dorm { dormCode: string; dName: string }

const CONDITION_OPTIONS = [
  { value: "open",        label: "Open (any student)" },
  { value: "class_only",  label: "Class Only" },
  { value: "stream_only", label: "Stream Only" },
];

function conditionBadge(condition: string, conditionValue: string | null) {
  if (condition === "open") return <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-sm">Open</span>;
  if (condition === "class_only") return <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-sm">Class: {conditionValue}</span>;
  return <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-sm">Stream: {conditionValue}</span>;
}

// ── Area Form ──────────────────────────────────────────────────────────────
// Three modes:
//   "custom"  — free-text name (default)
//   "dorm"    — pick from existing dorms → auto-name "<DormName> Dorm"
//   "stream"  — pick from existing streams → auto-name "Class Cleaners — <Stream>"
function AreaForm({
  initial,
  onSuccess,
  onCancel,
}: {
  initial?: CleaningArea;
  onSuccess: (created?: CleaningArea[]) => void;
  onCancel: () => void;
}) {
  // For edit mode we always use custom mode
  const [mode, setMode] = useState<"custom" | "dorm" | "stream">("custom");
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");

  // Dorm-mode state
  const [dorms, setDorms] = useState<Dorm[]>([]);
  const [selectedDorms, setSelectedDorms] = useState<string[]>([]);
  const [loadingDorms, setLoadingDorms] = useState(false);

  // Stream-mode state
  const [allStreams, setAllStreams] = useState<{ label: string; value: string }[]>([]);
  const [selectedStreams, setSelectedStreams] = useState<string[]>([]);
  const [loadingStreams, setLoadingStreams] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch dorms when switching to dorm mode
  useEffect(() => {
    if (mode !== "dorm" || dorms.length > 0) return;
    setLoadingDorms(true);
    fetch("/api/dorms?limit=100")
      .then((r) => r.json())
      .then((d) => setDorms(d.dorms ?? []))
      .catch(() => {})
      .finally(() => setLoadingDorms(false));
  }, [mode, dorms.length]);

  // Fetch streams when switching to stream mode — use current year
  useEffect(() => {
    if (mode !== "stream" || allStreams.length > 0) return;
    setLoadingStreams(true);
    // Get current year first, then fetch streams
    fetch("/api/academic-years")
      .then((r) => r.json())
      .then((years: AcademicYear[]) => {
        const current = years.find((y) => y.isCurrent) ?? years[0];
        if (!current) return;
        return fetch(`/api/students/streams-classes?yearId=${current.yearId}`)
          .then((r) => r.json())
          .then((d) => {
            const streams: { label: string; value: string }[] = [];
            const classMap: Record<string, string[]> = d.classMap ?? {};
            for (const cls of Object.keys(classMap).sort()) {
              for (const stream of classMap[cls]) {
                streams.push({ label: `${cls} — ${stream}`, value: stream });
              }
            }
            setAllStreams(streams);
          });
      })
      .catch(() => {})
      .finally(() => setLoadingStreams(false));
  }, [mode, allStreams.length]);

  function toggleDorm(dormCode: string) {
    setSelectedDorms((prev) =>
      prev.includes(dormCode) ? prev.filter((d) => d !== dormCode) : [...prev, dormCode],
    );
  }

  function toggleStream(stream: string) {
    setSelectedStreams((prev) =>
      prev.includes(stream) ? prev.filter((s) => s !== stream) : [...prev, stream],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (initial || mode === "custom") {
      // Single area create / edit
      if (!name.trim()) { setError("Name is required"); return; }
      setSaving(true);
      try {
        const res = await fetch(initial ? `/api/cleaning-areas/${initial.id}` : "/api/cleaning-areas", {
          method: initial ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, description }),
        });
        const data = await res.json();
        if (!res.ok) { setError(data.error ?? "Error saving"); return; }
        onSuccess([data]);
      } catch { setError("Network error"); } finally { setSaving(false); }
      return;
    }

    if (mode === "dorm") {
      if (selectedDorms.length === 0) { setError("Select at least one dorm"); return; }
      const names = selectedDorms.map((dc) => {
        const d = dorms.find((x) => x.dormCode === dc);
        return d ? `${d.dName} Dorm` : dc;
      });
      setSaving(true);
      try {
        const res = await fetch("/api/cleaning-areas/bulk-create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ names }),
        });
        const data = await res.json();
        if (!res.ok) { setError(data.error ?? "Error saving"); return; }
        onSuccess(data.created ?? []);
      } catch { setError("Network error"); } finally { setSaving(false); }
      return;
    }

    if (mode === "stream") {
      if (selectedStreams.length === 0) { setError("Select at least one stream"); return; }
      const names = selectedStreams.map((s) => {
        const item = allStreams.find((x) => x.value === s);
        return `Class Cleaners — ${item?.label ?? s}`;
      });
      setSaving(true);
      try {
        const res = await fetch("/api/cleaning-areas/bulk-create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ names }),
        });
        const data = await res.json();
        if (!res.ok) { setError(data.error ?? "Error saving"); return; }
        onSuccess(data.created ?? []);
      } catch { setError("Network error"); } finally { setSaving(false); }
    }
  }

  const fieldCls = "w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
  const tabCls = (active: boolean) =>
    `px-3 py-1.5 text-xs font-medium rounded-sm border transition-colors ${
      active
        ? "bg-primary text-neutral border-primary"
        : "bg-neutral text-primary border-primary/20 hover:border-primary/50"
    }`;

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-xl">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}

      {/* Mode picker — only shown when creating (not editing) */}
      {!initial && (
        <div>
          <label className="block text-xs font-medium text-neutral-text/60 mb-2">Create area from…</label>
          <div className="flex gap-2 flex-wrap">
            <button type="button" onClick={() => setMode("custom")} className={tabCls(mode === "custom")}>
              ✏️ Custom Name
            </button>
            <button type="button" onClick={() => setMode("dorm")} className={tabCls(mode === "dorm")}>
              🏠 From Dorms
            </button>
            <button type="button" onClick={() => setMode("stream")} className={tabCls(mode === "stream")}>
              📚 From Streams
            </button>
          </div>
        </div>
      )}

      {/* ── Custom mode ── */}
      {(initial || mode === "custom") && (
        <>
          <div>
            <label className="block text-sm font-medium text-neutral-text mb-1">
              Area Name <span className="text-accent">*</span>
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dining Hall, Block A Classrooms…"
              className={fieldCls}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-text mb-1">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description…"
              className={fieldCls}
            />
          </div>
        </>
      )}

      {/* ── Dorm mode ── */}
      {!initial && mode === "dorm" && (
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">
            Select Dorms <span className="text-accent">*</span>
          </label>
          <p className="text-xs text-neutral-text/50 mb-2">
            Each selected dorm creates one area named &ldquo;&lt;DormName&gt; Dorm&rdquo;. Already-existing names are skipped automatically.
          </p>
          {loadingDorms ? (
            <div className="text-sm text-neutral-text/50">Loading dorms…</div>
          ) : dorms.length === 0 ? (
            <div className="text-sm text-amber-700 border border-amber-200 bg-amber-50 px-3 py-2 rounded-sm">
              No dorms found. Please create dorms first in the Dorms section.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {dorms.map((d) => (
                <button
                  key={d.dormCode}
                  type="button"
                  onClick={() => toggleDorm(d.dormCode)}
                  className={`text-sm px-3 py-1.5 rounded-sm border transition-colors ${
                    selectedDorms.includes(d.dormCode)
                      ? "bg-primary text-neutral border-primary"
                      : "bg-neutral text-primary border-primary/20 hover:border-primary/50"
                  }`}
                >
                  {d.dName}
                </button>
              ))}
            </div>
          )}
          {selectedDorms.length > 0 && (
            <p className="text-xs text-neutral-text/50 mt-2">
              Will create: {selectedDorms.map((dc) => {
                const d = dorms.find((x) => x.dormCode === dc);
                return d ? `"${d.dName} Dorm"` : dc;
              }).join(", ")}
            </p>
          )}
        </div>
      )}

      {/* ── Stream mode ── */}
      {!initial && mode === "stream" && (
        <div>
          <label className="block text-sm font-medium text-neutral-text mb-1">
            Select Streams <span className="text-accent">*</span>
          </label>
          <p className="text-xs text-neutral-text/50 mb-2">
            Each stream creates one area named &ldquo;Class Cleaners — &lt;Class&gt; — &lt;Stream&gt;&rdquo;. Already-existing names are skipped automatically.
          </p>
          {loadingStreams ? (
            <div className="text-sm text-neutral-text/50">Loading streams…</div>
          ) : allStreams.length === 0 ? (
            <div className="text-sm text-amber-700 border border-amber-200 bg-amber-50 px-3 py-2 rounded-sm">
              No streams found for the current year. Please ensure students are enrolled.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {allStreams.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => toggleStream(s.value)}
                  className={`text-sm px-3 py-1.5 rounded-sm border transition-colors ${
                    selectedStreams.includes(s.value)
                      ? "bg-primary text-neutral border-primary"
                      : "bg-neutral text-primary border-primary/20 hover:border-primary/50"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
          {selectedStreams.length > 0 && (
            <p className="text-xs text-neutral-text/50 mt-2">
              Will create {selectedStreams.length} area{selectedStreams.length !== 1 ? "s" : ""}: {selectedStreams.map((s) => {
                const item = allStreams.find((x) => x.value === s);
                return `"Class Cleaners — ${item?.label ?? s}"`;
              }).join(", ")}
            </p>
          )}
        </div>
      )}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving}
          className="bg-primary text-neutral text-sm font-semibold px-5 py-2 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {saving
            ? "Saving…"
            : initial
              ? "Save Changes"
              : mode === "dorm"
                ? `Create ${selectedDorms.length || ""} Area${selectedDorms.length !== 1 ? "s" : ""} from Dorms`
                : mode === "stream"
                  ? `Create ${selectedStreams.length || ""} Area${selectedStreams.length !== 1 ? "s" : ""} from Streams`
                  : "Create Area"}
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

// ── Group Form ─────────────────────────────────────────────────────────────
function GroupForm({
  areaId,
  areaName,
  yearId,
  prefects,
  initial,
  onSuccess,
  onCancel,
}: {
  areaId: number;
  areaName: string;
  yearId: number;
  prefects: Prefect[];
  initial?: CleaningGroup;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [groupName, setGroupName] = useState(initial?.groupName ?? "");
  const [headcount, setHeadcount] = useState(String(initial?.headcount ?? ""));
  const [supervisorAdmNo, setSupervisorAdmNo] = useState(initial?.supervisorAdmNo ?? "");
  const [condition, setCondition] = useState(initial?.condition ?? "open");
  const [conditionValue, setConditionValue] = useState(initial?.conditionValue ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live classes and streams from the database for this year
  const [classes, setClasses] = useState<string[]>([]);
  const [classMap, setClassMap] = useState<Record<string, string[]>>({});
  const [loadingMeta, setLoadingMeta] = useState(false);

  // Cube dropdown — only active when area name ends with " Dorm"
  const isDormArea = areaName.trim().endsWith(" Dorm");
  const [cubeOptions, setCubeOptions] = useState<{ cubeId: number; location: string }[]>([]);
  const [loadingCubes, setLoadingCubes] = useState(false);

  useEffect(() => {
    if (!isDormArea) return;
    // Derive dorm name: strip trailing " Dorm" suffix
    const dormName = areaName.trim().slice(0, -5).trim(); // remove " Dorm"
    setLoadingCubes(true);
    // First find the dormCode that matches this dorm name
    fetch("/api/dorms?limit=100")
      .then((r) => r.json())
      .then(async (d) => {
        const match = (d.dorms ?? []).find(
          (dorm: { dormCode: string; dName: string }) =>
            dorm.dName.trim().toLowerCase() === dormName.toLowerCase()
        );
        if (!match) return;
        const cr = await fetch(`/api/cubes?dormCode=${encodeURIComponent(match.dormCode)}&limit=100`);
        const cd = await cr.json();
        setCubeOptions(
          (cd.cubes ?? []).map((c: { cubeId: number; location: string }) => ({
            cubeId: c.cubeId,
            location: c.location,
          }))
        );
      })
      .catch(() => {})
      .finally(() => setLoadingCubes(false));
  }, [isDormArea, areaName]);

  useEffect(() => {
    if (!yearId) return;
    setLoadingMeta(true);
    fetch(`/api/students/streams-classes?yearId=${yearId}`)
      .then((r) => r.json())
      .then((d) => { setClasses(d.classes ?? []); setClassMap(d.classMap ?? {}); })
      .catch(() => {})
      .finally(() => setLoadingMeta(false));
  }, [yearId]);

  function handleConditionChange(newCondition: string) {
    setCondition(newCondition);
    setConditionValue("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!groupName.trim() || !headcount || !supervisorAdmNo) { setError("Group name, headcount, and supervisor are required"); return; }
    if (condition !== "open" && !conditionValue.trim()) { setError("Condition value is required for Class Only or Stream Only"); return; }
    setSaving(true); setError(null);
    try {
      const res = await fetch(initial ? `/api/cleaning-groups/${initial.id}` : "/api/cleaning-groups", {
        method: initial ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ areaId, yearId, groupName, headcount: Number(headcount), supervisorAdmNo, condition, conditionValue: conditionValue || null }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error saving"); return; }
      onSuccess();
    } catch { setError("Network error"); } finally { setSaving(false); }
  }

  const fieldCls = "w-full border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {error && <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm">{error}</div>}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-neutral-text mb-1">
            {isDormArea ? "Cube" : "Group Name"} <span className="text-accent">*</span>
          </label>
          {isDormArea ? (
            loadingCubes ? (
              <div className={`${fieldCls} text-neutral-text/40`}>Loading cubes…</div>
            ) : cubeOptions.length > 0 ? (
              <select value={groupName} onChange={(e) => setGroupName(e.target.value)} className={fieldCls}>
                <option value="">Select a cube…</option>
                {cubeOptions.map((c) => (
                  <option key={c.cubeId} value={c.location}>{c.location}</option>
                ))}
              </select>
            ) : (
              <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="e.g. Cube 1, East Wing…" className={fieldCls} />
            )
          ) : (
            <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="e.g. Group A, Cube 1…" className={fieldCls} />
          )}
        </div>
        <div>
          <label className="block text-xs font-medium text-neutral-text mb-1">Headcount <span className="text-accent">*</span></label>
          <input type="number" min={1} value={headcount} onChange={(e) => setHeadcount(e.target.value)} placeholder="8" className={fieldCls} />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-neutral-text mb-1">Supervisor (Prefect) <span className="text-accent">*</span></label>
        <select value={supervisorAdmNo} onChange={(e) => setSupervisorAdmNo(e.target.value)} className={fieldCls}>
          <option value="">Select a prefect…</option>
          {prefects.map((p) => (
            <option key={p.id} value={p.stAdmNo}>
              {p.student.stName} — {p.roleName} ({p.student.cClass} {p.student.stream})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-neutral-text mb-1">Assignment Condition</label>
          <select value={condition} onChange={(e) => handleConditionChange(e.target.value)} className={fieldCls}>
            {CONDITION_OPTIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        {condition !== "open" && (
          <div>
            <label className="block text-xs font-medium text-neutral-text mb-1">
              {condition === "class_only" ? "Class" : "Stream"} <span className="text-accent">*</span>
            </label>
            {condition === "class_only" ? (
              loadingMeta ? (
                <div className={`${fieldCls} text-neutral-text/40`}>Loading classes…</div>
              ) : (
                <select value={conditionValue} onChange={(e) => setConditionValue(e.target.value)} className={fieldCls}>
                  <option value="">Select class…</option>
                  {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )
            ) : (
              loadingMeta ? (
                <div className={`${fieldCls} text-neutral-text/40`}>Loading streams…</div>
              ) : (
                <>
                  <select value={conditionValue} onChange={(e) => setConditionValue(e.target.value)} className={fieldCls}>
                    <option value="">Select stream…</option>
                    {classes.map((cls) => (
                      <optgroup key={cls} label={cls}>
                        {(classMap[cls] ?? []).map((s) => (
                          <option key={`${cls}-${s}`} value={s}>{s}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  {conditionValue && (
                    <p className="text-xs text-neutral-text/40 mt-0.5">
                      Only stream <strong>{conditionValue}</strong> students will be assigned here.
                    </p>
                  )}
                </>
              )
            )}
          </div>
        )}
      </div>

      {/* Contextual tip */}
      {isDormArea ? (
        <p className="text-xs text-neutral-text/40">
          Select a cube from <strong>{areaName}</strong>. Each cube will have its own cleaner group and supervisor.
        </p>
      ) : (
        <p className="text-xs text-neutral-text/40">
          Tip: use groups to represent cubes within a dorm (e.g. &ldquo;Cube 1&rdquo;, &ldquo;Cube 2&rdquo;) so each cube has its own cleaners.
        </p>
      )}

      <div className="flex gap-3">
        <button type="submit" disabled={saving} className="bg-primary text-neutral text-xs font-semibold px-4 py-1.5 rounded-sm hover:bg-primary/90 transition-colors disabled:opacity-50">
          {saving ? "Saving…" : initial ? "Save Changes" : "Add Group"}
        </button>
        <button type="button" onClick={onCancel} className="text-xs border border-primary/15 px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors">Cancel</button>
      </div>
    </form>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────
export default function CleaningAreasPage() {
  const [areas, setAreas] = useState<CleaningArea[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [prefects, setPrefects] = useState<Prefect[]>([]);
  const [groups, setGroups] = useState<Record<number, CleaningGroup[]>>({});
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [loadingGroups, setLoadingGroups] = useState<Set<number>>(new Set());
  const [showAreaForm, setShowAreaForm] = useState(false);
  const [editArea, setEditArea] = useState<CleaningArea | null>(null);
  const [addGroupFor, setAddGroupFor] = useState<number | null>(null);
  const [editGroup, setEditGroup] = useState<CleaningGroup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bulkResult, setBulkResult] = useState<{ created: number; skipped: string[] } | null>(null);

  const reloadAreas = useCallback(() => {
    fetch("/api/cleaning-areas?showAll=true")
      .then((r) => r.json())
      .then(setAreas)
      .catch(() => {});
  }, []);

  // Load years and areas
  useEffect(() => {
    Promise.all([
      fetch("/api/academic-years").then((r) => r.json()),
      fetch("/api/cleaning-areas?showAll=true").then((r) => r.json()),
    ])
      .then(([y, a]) => {
        setYears(y);
        const current = y.find((yr: AcademicYear) => yr.isCurrent);
        if (current) setSelectedYear(current.yearId);
        setAreas(a);
        setLoadingAreas(false);
      })
      .catch(() => setLoadingAreas(false));
  }, []);

  // Load prefects for selected year
  useEffect(() => {
    if (!selectedYear) return;
    fetch(`/api/prefects?yearId=${selectedYear}&limit=200`)
      .then((r) => r.json())
      .then((d) => setPrefects(d.data ?? []))
      .catch(() => {});
  }, [selectedYear]);

  const loadGroups = useCallback(async (areaId: number) => {
    if (!selectedYear) return;
    setLoadingGroups((prev) => new Set(prev).add(areaId));
    const res = await fetch(`/api/cleaning-groups?areaId=${areaId}&yearId=${selectedYear}&showAll=true`);
    const data = await res.json();
    setGroups((prev) => ({ ...prev, [areaId]: data }));
    setLoadingGroups((prev) => { const s = new Set(prev); s.delete(areaId); return s; });
  }, [selectedYear]);

  function toggleExpand(areaId: number) {
    setExpanded((prev) => {
      const s = new Set(prev);
      if (s.has(areaId)) { s.delete(areaId); }
      else { s.add(areaId); if (!groups[areaId]) loadGroups(areaId); }
      return s;
    });
  }

  async function handleDeactivateArea(area: CleaningArea) {
    const action = area.isActive ? "deactivate" : "reactivate";
    if (!confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} "${area.name}"?`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/cleaning-areas/${area.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !area.isActive }),
      });
      if (!res.ok) { const d = await res.json(); setError(d.error ?? "Error"); return; }
      setAreas((prev) => prev.map((a) => a.id === area.id ? { ...a, isActive: !area.isActive } : a));
    } catch { setError("Network error"); }
  }

  async function handleDeactivateGroup(group: CleaningGroup) {
    const action = group.isActive ? "deactivate" : "reactivate";
    if (!confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} group "${group.groupName}"?`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/cleaning-groups/${group.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !group.isActive }),
      });
      if (!res.ok) { const d = await res.json(); setError(d.error ?? "Error"); return; }
      loadGroups(group.areaId);
    } catch { setError("Network error"); }
  }

  const selectCls = "border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-primary">Cleaning Areas</h1>
          <p className="text-xs text-neutral-text/50 mt-0.5">
            Define school-wide cleaning areas and their groups. Use &ldquo;From Dorms&rdquo; or &ldquo;From Streams&rdquo; to create areas quickly.
          </p>
        </div>
        <button
          onClick={() => { setShowAreaForm(true); setBulkResult(null); }}
          className="bg-accent text-primary text-sm font-semibold px-4 py-2 rounded-sm hover:bg-accent/90 transition-colors"
        >
          + New Area
        </button>
      </div>

      {/* New area form */}
      {showAreaForm && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm p-5 mb-6">
          <h2 className="text-sm font-semibold text-primary mb-4">Create Cleaning Area</h2>
          <AreaForm
            onSuccess={(created) => {
              setShowAreaForm(false);
              reloadAreas();
              if (created && created.length > 1) {
                setBulkResult({ created: created.length, skipped: [] });
              }
            }}
            onCancel={() => setShowAreaForm(false)}
          />
        </div>
      )}

      {/* Bulk result banner */}
      {bulkResult && (
        <div className="border border-green-300 bg-green-50 text-green-800 text-sm px-4 py-3 rounded-sm mb-4 flex items-center justify-between gap-2">
          <span>✓ {bulkResult.created} area{bulkResult.created !== 1 ? "s" : ""} created.
            {bulkResult.skipped.length > 0 && ` Skipped already-existing: ${bulkResult.skipped.join(", ")}`}
          </span>
          <button onClick={() => setBulkResult(null)} className="underline text-xs shrink-0">Dismiss</button>
        </div>
      )}

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error}{" "}
          <button onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {/* Year selector */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <label className="text-sm font-medium text-neutral-text">Academic Year:</label>
        <select
          value={selectedYear ?? ""}
          onChange={(e) => { setSelectedYear(Number(e.target.value)); setGroups({}); }}
          className={selectCls}
        >
          {years.map((y) => (
            <option key={y.yearId} value={y.yearId}>{y.label}{y.isCurrent ? " (current)" : ""}</option>
          ))}
        </select>
        <span className="text-xs text-neutral-text/50">{areas.length} area{areas.length !== 1 ? "s" : ""}</span>
      </div>

      {/* Areas list */}
      {loadingAreas ? (
        <div className="border border-primary/15 rounded-sm overflow-hidden">
          <table className="w-full text-sm"><tbody><LoadingRows cols={3} rows={4} /></tbody></table>
        </div>
      ) : areas.length === 0 ? (
        <EmptyState icon="🧹" title="No cleaning areas yet" description="Click '+ New Area' to create the first one. You can import from dorms or streams." />
      ) : (
        <div className="space-y-3">
          {areas.map((area) => (
            <div key={area.id} className={`border rounded-sm ${area.isActive ? "border-primary/15" : "border-primary/8 opacity-60"}`}>
              {/* Area header row */}
              <div className="flex items-center justify-between px-4 py-3 gap-3">
                <button
                  onClick={() => toggleExpand(area.id)}
                  className="flex items-center gap-2 text-left flex-1 min-w-0"
                >
                  <span className={`text-xs transition-transform ${expanded.has(area.id) ? "rotate-90" : ""}`}>▶</span>
                  <div className="min-w-0">
                    <span className="font-semibold text-primary text-sm">{area.name}</span>
                    {area.description && (
                      <span className="text-xs text-neutral-text/50 ml-2 truncate">{area.description}</span>
                    )}
                  </div>
                  {!area.isActive && (
                    <span className="text-xs bg-neutral-text/10 text-neutral-text/50 px-2 py-0.5 rounded-sm shrink-0">inactive</span>
                  )}
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => setEditArea(area)}
                    className="text-xs text-primary underline hover:text-primary/70 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => handleDeactivateArea(area)}
                    className={`text-xs underline transition-colors ${area.isActive ? "text-red-600 hover:text-red-800" : "text-green-600 hover:text-green-800"}`}
                  >
                    {area.isActive ? "Deactivate" : "Reactivate"}
                  </button>
                </div>
              </div>

              {/* Edit area form */}
              {editArea?.id === area.id && (
                <div className="border-t border-primary/10 bg-primary/5 px-4 py-4">
                  <AreaForm
                    initial={area}
                    onSuccess={() => {
                      setEditArea(null);
                      reloadAreas();
                    }}
                    onCancel={() => setEditArea(null)}
                  />
                </div>
              )}

              {/* Groups panel (expanded) */}
              {expanded.has(area.id) && (
                <div className="border-t border-primary/10">
                  {loadingGroups.has(area.id) ? (
                    <div className="px-4 py-3 text-sm text-neutral-text/50">Loading groups…</div>
                  ) : (
                    <>
                      {/* Groups table */}
                      {(groups[area.id] ?? []).length === 0 ? (
                        <div className="px-4 py-3 text-sm text-neutral-text/50">No groups yet for this year. Add one below.</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-primary/5 border-b border-primary/10">
                              <tr>
                                <th className="text-left px-4 py-2">Group / Cube</th>
                                <th className="text-left px-4 py-2">Condition</th>
                                <th className="text-left px-4 py-2">Supervisor</th>
                                <th className="text-center px-4 py-2">Assigned / Capacity</th>
                                <th className="text-right px-4 py-2">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(groups[area.id] ?? []).map((g) => (
                                <>
                                  <tr key={g.id} className={`border-t border-primary/8 hover:bg-primary/5 transition-colors ${!g.isActive ? "opacity-50" : ""}`}>
                                    <td className="px-4 py-2 font-medium">{g.groupName}</td>
                                    <td className="px-4 py-2">{conditionBadge(g.condition, g.conditionValue)}</td>
                                    <td className="px-4 py-2 text-neutral-text/70">{g.supervisor.stName}</td>
                                    <td className="px-4 py-2 text-center">
                                      <span className={`font-mono ${g._count.cleanerAssignments >= g.headcount ? "text-green-600" : "text-primary"}`}>
                                        {g._count.cleanerAssignments}/{g.headcount}
                                      </span>
                                    </td>
                                    <td className="px-4 py-2 text-right">
                                      <button
                                        onClick={() => setEditGroup(g)}
                                        className="text-primary underline hover:text-primary/70 mr-3 transition-colors"
                                      >
                                        Edit
                                      </button>
                                      <button
                                        onClick={() => handleDeactivateGroup(g)}
                                        className={`underline transition-colors ${g.isActive ? "text-red-600 hover:text-red-800" : "text-green-600 hover:text-green-800"}`}
                                      >
                                        {g.isActive ? "Deactivate" : "Reactivate"}
                                      </button>
                                    </td>
                                  </tr>
                                  {/* Edit group inline form */}
                                  {editGroup?.id === g.id && (
                                    <tr key={`edit-${g.id}`}>
                                      <td colSpan={5} className="px-4 py-4 bg-primary/5 border-t border-primary/10">
                                        <GroupForm
                                          areaId={area.id}
                                          areaName={area.name}
                                          yearId={selectedYear!}
                                          prefects={prefects}
                                          initial={g}
                                          onSuccess={() => { setEditGroup(null); loadGroups(area.id); }}
                                          onCancel={() => setEditGroup(null)}
                                        />
                                      </td>
                                    </tr>
                                  )}
                                </>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Add group form */}
                      {addGroupFor === area.id ? (
                        <div className="border-t border-primary/10 px-4 py-4 bg-primary/5">
                          <p className="text-xs font-semibold text-primary mb-3">Add Group / Cube to {area.name}</p>
                          {prefects.length === 0 ? (
                            <div className="text-sm text-amber-700 border border-amber-200 bg-amber-50 px-3 py-2 rounded-sm">
                              No prefects found for this year. Please assign prefects first before creating groups.
                            </div>
                          ) : (
                            <GroupForm
                              areaId={area.id}
                              areaName={area.name}
                              yearId={selectedYear!}
                              prefects={prefects}
                              onSuccess={() => { setAddGroupFor(null); loadGroups(area.id); }}
                              onCancel={() => setAddGroupFor(null)}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="border-t border-primary/10 px-4 py-2">
                          <button
                            onClick={() => { setAddGroupFor(area.id); setEditGroup(null); }}
                            className="text-xs text-accent font-semibold hover:text-accent/80 transition-colors"
                          >
                            + Add Group / Cube
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
