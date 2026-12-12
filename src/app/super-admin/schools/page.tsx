"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";

// ── Types ────────────────────────────────────────────────────────────────────
interface School {
  id: number;
  name: string;
  code: string;
  status: string;
  slug: string;
  createdAt: string;
  _count: {
    students: number;
    users: number;
    subscriptions: number;
  };
}

// ── Status badge ─────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  if (status === "active") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700">
        Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
      Suspended
    </span>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <tr key={i} className="border-t border-primary/10 animate-pulse">
          {Array.from({ length: 7 }).map((__, j) => (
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
export default function SchoolsPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    fetch("/api/super-admin/schools")
      .then((r) => r.json())
      .then((d) => setSchools(Array.isArray(d) ? d : []))
      .catch(() => setError("Failed to load schools"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return schools;
    const q = search.toLowerCase();
    return schools.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q)
    );
  }, [schools, search]);

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-primary">Schools</h1>
          <p className="text-xs text-neutral-text/50 mt-0.5">
            All tenant schools on the platform
          </p>
        </div>
        <Link
          href="/super-admin/schools/new"
          className="bg-primary text-neutral font-semibold py-2 px-4 rounded-sm text-sm hover:bg-primary/90 transition-colors"
        >
          + New School
        </Link>
      </div>

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error}
        </div>
      )}

      {/* Search */}
      <div className="mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or code…"
          className="w-full sm:max-w-xs border border-primary/20 rounded-sm px-3 py-2 text-sm bg-neutral text-neutral-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-2">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="border border-primary/10 rounded-sm p-3 animate-pulse space-y-2">
              <div className="h-3 bg-primary/10 rounded-sm w-2/3" />
              <div className="h-3 bg-primary/10 rounded-sm w-1/3" />
            </div>
          ))
        ) : filtered.length === 0 ? (
          <p className="text-sm text-neutral-text/40 text-center py-8">
            {schools.length === 0 ? "No schools yet" : "No schools match your search"}
          </p>
        ) : (
          filtered.map((school) => (
            <div key={school.id} className="border border-primary/15 rounded-sm p-3">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <p className="text-sm font-semibold text-primary">{school.name}</p>
                  <p className="text-xs font-mono text-neutral-text/50 mt-0.5">{school.code}</p>
                </div>
                <StatusBadge status={school.status} />
              </div>
              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="text-center">
                  <p className="text-xs text-neutral-text/40">Students</p>
                  <p className="text-sm font-semibold text-neutral-text/70">{school._count.students}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-neutral-text/40">Users</p>
                  <p className="text-sm font-semibold text-neutral-text/70">{school._count.users}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-neutral-text/40">Subs</p>
                  <p className="text-sm font-semibold text-neutral-text/70">{school._count.subscriptions}</p>
                </div>
              </div>
              <Link
                href={`/super-admin/schools/${school.id}`}
                className="block text-center border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors"
              >
                View →
              </Link>
            </div>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block border border-primary/15 rounded-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-2.5">Name</th>
              <th className="text-left px-4 py-2.5">Code</th>
              <th className="text-left px-4 py-2.5">Status</th>
              <th className="text-right px-4 py-2.5">Students</th>
              <th className="text-right px-4 py-2.5">Users</th>
              <th className="text-right px-4 py-2.5">Subscriptions</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonRows />
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-neutral-text/40">
                  {schools.length === 0 ? "No schools yet" : "No schools match your search"}
                </td>
              </tr>
            ) : (
              filtered.map((school) => (
                <tr
                  key={school.id}
                  className="border-t border-primary/10 hover:bg-primary/5 transition-colors"
                >
                  <td className="px-4 py-2.5 font-medium text-primary">{school.name}</td>
                  <td className="px-4 py-2.5 text-xs text-neutral-text/60 font-mono">
                    {school.code}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={school.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right text-neutral-text/70">
                    {school._count.students}
                  </td>
                  <td className="px-4 py-2.5 text-right text-neutral-text/70">
                    {school._count.users}
                  </td>
                  <td className="px-4 py-2.5 text-right text-neutral-text/70">
                    {school._count.subscriptions}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Link
                      href={`/super-admin/schools/${school.id}`}
                      className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
