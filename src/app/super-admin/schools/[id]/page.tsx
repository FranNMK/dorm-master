"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

// ── Types ────────────────────────────────────────────────────────────────────
interface Subscription {
  id: number;
  moduleKey: string;
  tierKey: string;
  status: string;
  startsAt: string;
  expiresAt: string | null;
}

interface School {
  id: number;
  name: string;
  slug: string;
  code: string;
  motto: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  studentQuota: number;
  enabledModules: string[];
  createdAt: string;
  _count: {
    students: number;
    users: number;
    dorms: number;
    beds: number;
    subscriptions: number;
  };
  subscriptions: Subscription[];
  onboarding: {
    hasAcademicYear: boolean;
    hasDorms: boolean;
    hasBeds: boolean;
    hasStudents: boolean;
    hasUsers: boolean;
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(ts: string | null) {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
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
  if (status === "trial") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-700">
        Trial
      </span>
    );
  }
  if (status === "suspended") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
        Suspended
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-text/50">
      {status}
    </span>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="border border-primary/20 bg-neutral rounded-sm p-4">
      <p className="text-xs text-neutral-text/50 uppercase tracking-wide font-semibold">{label}</p>
      <p className="text-2xl font-bold mt-1 text-primary">{value}</p>
    </div>
  );
}

// ── Grant Subscription Form ───────────────────────────────────────────────────
function GrantSubscriptionForm({
  schoolId,
  onGranted,
}: {
  schoolId: number;
  onGranted: () => void;
}) {
  const [moduleKey, setModuleKey] = useState("dorm_management");
  const [tierKey,   setTierKey]   = useState("sprout");
  const [subStatus, setSubStatus] = useState("active");
  const [expiresAt, setExpiresAt] = useState("");
  const [saving,    setSaving]    = useState(false);
  const [error,     setError]     = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const res = await fetch(`/api/super-admin/schools/${schoolId}/subscriptions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleKey,
          tierKey,
          status: subStatus,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error"); return; }
      onGranted();
    } catch {
      setError("Network error");
    } finally {
      setSaving(false);
    }
  }

  const selectCls =
    "border border-primary/20 rounded-sm px-3 py-2 text-sm bg-neutral text-neutral-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <form onSubmit={handleSubmit} className="border border-primary/15 rounded-sm p-4 mt-4 bg-primary/[0.02]">
      <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
        Grant Subscription
      </p>
      {error && (
        <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm mb-3">
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <div>
          <label className="block text-xs text-neutral-text/60 mb-1">Module</label>
          <select value={moduleKey} onChange={(e) => setModuleKey(e.target.value)} className={selectCls + " w-full"}>
            <option value="dorm_management">Dorm Management</option>
            <option value="duty_roster">Duty Roster</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-neutral-text/60 mb-1">Tier</label>
          <select value={tierKey} onChange={(e) => setTierKey(e.target.value)} className={selectCls + " w-full"}>
            <option value="sprout">Sprout</option>
            <option value="growth">Growth</option>
            <option value="academy">Academy</option>
            <option value="campus">Campus</option>
            <option value="enterprise">Enterprise</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-neutral-text/60 mb-1">Status</label>
          <select value={subStatus} onChange={(e) => setSubStatus(e.target.value)} className={selectCls + " w-full"}>
            <option value="active">Active</option>
            <option value="trial">Trial</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-neutral-text/60 mb-1">
            Expires At <span className="text-neutral-text/30">(optional)</span>
          </label>
          <input
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className={selectCls + " w-full"}
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={saving}
        className="bg-primary text-neutral font-semibold py-2 px-4 rounded-sm text-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
      >
        {saving ? "Granting…" : "Grant Subscription"}
      </button>
    </form>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function SchoolDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [school,         setSchool]         = useState<School | null>(null);
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState<string | null>(null);
  const [actionLoading,  setActionLoading]  = useState(false);
  const [showGrantForm,  setShowGrantForm]  = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/super-admin/schools/${id}`);
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Failed to load"); return; }
      setSchool(data);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // ── Actions ───────────────────────────────────────────────────────────────
  async function handleStatusToggle() {
    if (!school) return;
    const newStatus = school.status === "active" ? "suspended" : "active";
    const verb = newStatus === "suspended" ? "suspend" : "activate";
    if (!window.confirm(`Are you sure you want to ${verb} "${school.name}"?`)) return;

    setActionLoading(true);
    try {
      const res = await fetch(`/api/super-admin/schools/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) { load(); }
      else {
        const d = await res.json();
        setError(d.error ?? "Failed to update status");
      }
    } catch {
      setError("Network error");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleForceLogout() {
    if (!school) return;
    if (!window.confirm(`Force-logout ALL users of "${school.name}"? They will be signed out immediately.`)) return;

    setActionLoading(true);
    try {
      const res = await fetch(`/api/super-admin/schools/${id}/force-logout`, { method: "POST" });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error ?? "Failed to force logout");
      }
    } catch {
      setError("Network error");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleExportStudents() {
    const link = document.createElement("a");
    link.href = `/api/super-admin/schools/${id}/export`;
    link.download = `students-${id}.csv`;
    link.click();
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto animate-pulse space-y-4">
        <div className="h-8 bg-primary/10 rounded-sm w-64" />
        <div className="grid grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="border border-primary/10 rounded-sm h-20 bg-primary/5" />
          ))}
        </div>
        <div className="border border-primary/10 rounded-sm h-40 bg-primary/5" />
      </div>
    );
  }

  if (error || !school) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm">
          {error ?? "School not found"}
        </div>
        <Link href="/super-admin/schools" className="text-xs text-primary underline mt-3 inline-block">
          ← Back to Schools
        </Link>
      </div>
    );
  }

  const { onboarding } = school;
  const onboardingChecklist = [
    { label: "Admin user created",    done: onboarding.hasUsers         },
    { label: "Academic year created", done: onboarding.hasAcademicYear  },
    { label: "Dormitory added",       done: onboarding.hasDorms         },
    { label: "Bed added",             done: onboarding.hasBeds          },
    { label: "Student enrolled",      done: onboarding.hasStudents      },
  ];

  return (
    <div className="max-w-4xl mx-auto">
      {/* ── Header ── */}
      <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <Link
              href="/super-admin/schools"
              className="text-xs text-neutral-text/50 hover:text-primary transition-colors"
            >
              ← Schools
            </Link>
          </div>
          <div className="flex items-center gap-3 mt-1">
            <h1 className="text-xl font-bold text-primary">{school.name}</h1>
            <span className="text-xs font-mono text-neutral-text/50">{school.code}</span>
            <StatusBadge status={school.status} />
          </div>
          {school.motto && (
            <p className="text-xs text-neutral-text/40 mt-0.5 italic">{school.motto}</p>
          )}
        </div>

        {/* Quick actions */}
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <button
            onClick={handleForceLogout}
            disabled={actionLoading}
            className="w-full sm:w-auto justify-center border border-red-200 text-red-600 text-sm px-3 py-1.5 rounded-sm hover:bg-red-50 transition-colors disabled:opacity-50"
          >
            Force Logout
          </button>
          <button
            onClick={handleExportStudents}
            disabled={actionLoading}
            className="w-full sm:w-auto justify-center border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors disabled:opacity-50"
          >
            Export Students
          </button>
          <button
            onClick={handleStatusToggle}
            disabled={actionLoading}
            className={
              school.status === "active"
                ? "w-full sm:w-auto justify-center border border-red-200 text-red-600 text-sm px-3 py-1.5 rounded-sm hover:bg-red-50 transition-colors disabled:opacity-50"
                : "w-full sm:w-auto justify-center border border-green-300 text-green-700 text-sm px-3 py-1.5 rounded-sm hover:bg-green-50 transition-colors disabled:opacity-50"
            }
          >
            {school.status === "active" ? "Suspend School" : "Activate School"}
          </button>
        </div>
      </div>

      {/* ── Stats Row ── */}
      <section className="mb-6">
        <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
          Stats
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <StatCard label="Students"      value={school._count.students}      />
          <StatCard label="Users"         value={school._count.users}         />
          <StatCard label="Dorms"         value={school._count.dorms}         />
          <StatCard label="Beds"          value={school._count.beds}          />
          <StatCard label="Subscriptions" value={school._count.subscriptions} />
        </div>
      </section>

      {/* ── Onboarding Checklist ── */}
      <section className="mb-6">
        <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
          Onboarding Checklist
        </p>
        <div className="border border-primary/15 rounded-sm p-4">
          <ul className="space-y-2">
            {onboardingChecklist.map((item) => (
              <li key={item.label} className="flex items-center gap-2 text-sm">
                {item.done ? (
                  <span className="text-green-600 font-bold text-base leading-none">✓</span>
                ) : (
                  <span className="text-red-500 font-bold text-base leading-none">✗</span>
                )}
                <span className={item.done ? "text-neutral-text/70" : "text-neutral-text/40"}>
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Subscriptions ── */}
      <section className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider">
            Subscriptions
          </p>
          <button
            onClick={() => setShowGrantForm((v) => !v)}
            className="border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors"
          >
            {showGrantForm ? "Cancel" : "+ Grant Subscription"}
          </button>
        </div>

        {/* Mobile subscription cards */}
        <div className="md:hidden space-y-2">
          {school.subscriptions.length === 0 ? (
            <p className="text-sm text-neutral-text/40 text-center py-6 border border-primary/15 rounded-sm">
              No subscriptions yet
            </p>
          ) : (
            school.subscriptions.map((sub) => (
              <div key={sub.id} className="border border-primary/15 rounded-sm p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-semibold text-primary capitalize">
                    {sub.moduleKey.replace(/_/g, " ")}
                  </p>
                  <StatusBadge status={sub.status} />
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-neutral-text/40">Tier</p>
                    <p className="text-neutral-text/70 capitalize">{sub.tierKey}</p>
                  </div>
                  <div>
                    <p className="text-neutral-text/40">Starts</p>
                    <p className="text-neutral-text/70">{formatDate(sub.startsAt)}</p>
                  </div>
                  <div>
                    <p className="text-neutral-text/40">Expires</p>
                    <p className="text-neutral-text/70">{formatDate(sub.expiresAt)}</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop subscription table */}
        <div className="hidden md:block border border-primary/15 rounded-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-4 py-2.5">Module</th>
                <th className="text-left px-4 py-2.5">Tier</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-left px-4 py-2.5">Starts</th>
                <th className="text-left px-4 py-2.5">Expires</th>
              </tr>
            </thead>
            <tbody>
              {school.subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-sm text-neutral-text/40">
                    No subscriptions yet
                  </td>
                </tr>
              ) : (
                school.subscriptions.map((sub) => (
                  <tr
                    key={sub.id}
                    className="border-t border-primary/10 hover:bg-primary/5 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-medium text-primary capitalize">
                      {sub.moduleKey.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-2.5 text-neutral-text/70 capitalize">{sub.tierKey}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={sub.status} />
                    </td>
                    <td className="px-4 py-2.5 text-xs text-neutral-text/60">
                      {formatDate(sub.startsAt)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-neutral-text/60">
                      {formatDate(sub.expiresAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {showGrantForm && (
          <GrantSubscriptionForm
            schoolId={school.id}
            onGranted={() => { setShowGrantForm(false); load(); }}
          />
        )}
      </section>

      {/* ── Info ── */}
      <section>
        <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
          School Info
        </p>
        <div className="border border-primary/15 rounded-sm p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
          <div>
            <p className="text-xs text-neutral-text/40">Slug</p>
            <p className="font-mono text-neutral-text/70">{school.slug}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-text/40">Student Quota</p>
            <p className="text-neutral-text/70">{school.studentQuota}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-text/40">Created</p>
            <p className="text-neutral-text/70">{formatDate(school.createdAt)}</p>
          </div>
          {school.address && (
            <div>
              <p className="text-xs text-neutral-text/40">Address</p>
              <p className="text-neutral-text/70">{school.address}</p>
            </div>
          )}
          {school.phone && (
            <div>
              <p className="text-xs text-neutral-text/40">Phone</p>
              <p className="text-neutral-text/70">{school.phone}</p>
            </div>
          )}
          {school.email && (
            <div>
              <p className="text-xs text-neutral-text/40">Email</p>
              <p className="text-neutral-text/70">{school.email}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-neutral-text/40">Enabled Modules</p>
            <p className="text-neutral-text/70">
              {(school.enabledModules as string[]).length > 0
                ? (school.enabledModules as string[]).map((m) => m.replace(/_/g, " ")).join(", ")
                : "—"}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
