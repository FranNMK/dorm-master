"use client";

import { useState, useEffect, useCallback } from "react";

// ── Types ────────────────────────────────────────────────────────────────────
interface AuditEntry {
  id: number;
  timestamp: string;
  school: { name: string } | null;
  schoolId: number;
  action: string;
  targetTable: string | null;
  rowCount: number | null;
  userId: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(ts: string) {
  return new Date(ts).toLocaleString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => (
        <tr key={i} className="border-t border-primary/10 animate-pulse">
          {Array.from({ length: 6 }).map((__, j) => (
            <td key={j} className="px-4 py-2.5">
              <div className="h-3 bg-primary/10 rounded-sm" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function AuditPage() {
  const [data,    setData]    = useState<AuditEntry[]>([]);
  const [total,   setTotal]   = useState(0);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [page,    setPage]    = useState(1);

  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      const res = await fetch(`/api/super-admin/audit?${params}`);
      const json = await res.json();
      if (!res.ok) { setError(json.error ?? "Failed to load audit log"); return; }
      setData(json.data ?? []);
      setTotal(json.total ?? 0);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const totalPages = Math.ceil(total / LIMIT);

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-xl font-bold text-primary">Audit Log</h1>
        <p className="text-xs text-neutral-text/50 mt-0.5">
          Cross-school action history — {total} total entries
        </p>
      </div>

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error}
        </div>
      )}

      {/* Pagination top */}
      {totalPages > 1 && (
        <div className="flex items-center gap-3 mb-4 text-sm">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1 || loading}
            className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40"
          >
            ← Previous
          </button>
          <span className="text-xs text-neutral-text/50">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages || loading}
            className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40"
          >
            Next →
          </button>
        </div>
      )}

      {/* Mobile card list */}
      <div className="md:hidden space-y-2">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="border border-primary/10 rounded-sm p-3 animate-pulse space-y-2">
              <div className="h-3 bg-primary/10 rounded-sm w-1/2" />
              <div className="h-3 bg-primary/10 rounded-sm w-3/4" />
              <div className="h-3 bg-primary/10 rounded-sm w-1/3" />
            </div>
          ))
        ) : data.length === 0 ? (
          <p className="text-sm text-neutral-text/40 text-center py-8">No audit entries found</p>
        ) : (
          data.map((entry) => (
            <div key={entry.id} className="border border-primary/15 rounded-sm p-3">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-sm font-semibold text-primary truncate">
                  {entry.school?.name ?? <span className="text-neutral-text/30">—</span>}
                </span>
                <span className="text-xs text-neutral-text/40 shrink-0">
                  {formatDate(entry.timestamp)}
                </span>
              </div>
              <p className="text-xs font-mono text-neutral-text/70 mb-1 break-all">{entry.action}</p>
              <div className="flex items-center gap-3 text-xs text-neutral-text/50 flex-wrap">
                {entry.targetTable && <span>{entry.targetTable}</span>}
                {entry.rowCount != null && <span>{entry.rowCount} rows</span>}
                <span className="truncate max-w-[200px]">{entry.userId}</span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block border border-primary/15 rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-2.5">School</th>
              <th className="text-left px-4 py-2.5">Action</th>
              <th className="text-left px-4 py-2.5">Target Table</th>
              <th className="text-right px-4 py-2.5">Rows</th>
              <th className="text-left px-4 py-2.5">Actor</th>
              <th className="text-left px-4 py-2.5">Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonRows />
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-neutral-text/40">
                  No audit entries found
                </td>
              </tr>
            ) : (
              data.map((entry) => (
                <tr
                  key={entry.id}
                  className="border-t border-primary/10 hover:bg-primary/5 transition-colors"
                >
                  <td className="px-4 py-2.5 font-medium text-primary">
                    {entry.school?.name ?? (
                      <span className="text-neutral-text/30">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-neutral-text/70 font-mono text-xs">
                    {entry.action}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-neutral-text/60">
                    {entry.targetTable ?? <span className="text-neutral-text/30">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right text-neutral-text/60">
                    {entry.rowCount ?? <span className="text-neutral-text/30">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-neutral-text/60 max-w-[160px] truncate">
                    {entry.userId}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-neutral-text/50">
                    {formatDate(entry.timestamp)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination bottom */}
      {totalPages > 1 && (
        <div className="flex items-center gap-3 mt-4 text-sm">
          <button
            onClick={() => { setPage((p) => Math.max(1, p - 1)); window.scrollTo(0, 0); }}
            disabled={page === 1 || loading}
            className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40"
          >
            ← Previous
          </button>
          <span className="text-xs text-neutral-text/50">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => { setPage((p) => Math.min(totalPages, p + 1)); window.scrollTo(0, 0); }}
            disabled={page === totalPages || loading}
            className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-40"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
