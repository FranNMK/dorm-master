"use client";

import { useState, useEffect } from "react";

// ── Types ────────────────────────────────────────────────────────────────────
interface ActivityEntry {
  id: number;
  timestamp: string;
  school: { name: string } | null;
  action: string;
  userId: string;
}

interface StatsData {
  totalSchools: number;
  activeSchools: number;
  suspendedSchools: number;
  totalStudents: number;
  totalUsers: number;
  totalSubscriptions: number;
  recentActivity: ActivityEntry[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(ts: string) {
  return new Date(ts).toLocaleString("en-KE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Stat Card ─────────────────────────────────────────────────────────────────
function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
}) {
  return (
    <div
      className={`border rounded-sm p-4 ${
        accent ? "border-accent bg-accent/5" : "border-primary/20 bg-neutral"
      }`}
    >
      <p className="text-xs text-neutral-text/50 uppercase tracking-wide font-semibold">
        {label}
      </p>
      <p className="text-3xl font-bold mt-1 text-primary">{value}</p>
    </div>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function Skeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="border border-primary/10 rounded-sm p-4 h-20 bg-primary/5" />
        ))}
      </div>
      <div className="border border-primary/10 rounded-sm h-56 bg-primary/5" />
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function SuperAdminDashboardPage() {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/super-admin/stats")
      .then((r) => r.json())
      .then((d) => setStats(d))
      .catch(() => setError("Failed to load stats"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-primary">Platform Dashboard</h1>
        <p className="text-neutral-text/70 mt-1 text-sm">
          Real-time overview of all schools on the platform
        </p>
      </div>

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error}
        </div>
      )}

      {loading ? (
        <Skeleton />
      ) : stats ? (
        <>
          {/* KPI Cards */}
          <section className="mb-8">
            <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
              Platform Overview
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <StatCard label="Total Schools"       value={stats.totalSchools}       />
              <StatCard label="Active"              value={stats.activeSchools}       accent />
              <StatCard label="Suspended"           value={stats.suspendedSchools}   />
              <StatCard label="Total Students"      value={stats.totalStudents}      />
              <StatCard label="Total Staff"         value={stats.totalUsers}         />
              <StatCard label="Active Subscriptions" value={stats.totalSubscriptions} />
            </div>
          </section>

          {/* Activity Feed */}
          <section>
            <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
              Recent Activity
            </p>
            <div className="border border-primary/15 rounded-sm p-4">
              {stats.recentActivity.length === 0 ? (
                <p className="text-sm text-neutral-text/40 text-center py-6">No activity yet</p>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-2 md:hidden">
                    {stats.recentActivity.map((entry) => (
                      <div key={entry.id} className="border border-primary/10 rounded-sm p-3">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-semibold text-primary truncate">
                            {entry.school?.name ?? "—"}
                          </span>
                          <span className="text-xs text-neutral-text/40 shrink-0">
                            {formatDate(entry.timestamp)}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-text/70 mb-1">{entry.action}</p>
                        <p className="text-xs text-neutral-text/40 truncate">{entry.userId}</p>
                      </div>
                    ))}
                  </div>

                  {/* Desktop rows */}
                  <div className="hidden md:block space-y-2">
                    {stats.recentActivity.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-start gap-3 text-sm border-b border-primary/5 pb-2"
                      >
                        <span className="text-xs text-neutral-text/40 w-32 shrink-0">
                          {formatDate(entry.timestamp)}
                        </span>
                        <span className="text-xs font-semibold text-primary w-28 shrink-0 truncate">
                          {entry.school?.name ?? "—"}
                        </span>
                        <span className="text-xs text-neutral-text/70">{entry.action}</span>
                        <span className="text-xs text-neutral-text/40 ml-auto truncate max-w-[140px]">
                          {entry.userId}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
