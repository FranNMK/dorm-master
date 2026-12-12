"use client";

import { useState, useEffect, useCallback } from "react";

// ── Types ────────────────────────────────────────────────────────────────────
interface Coupon {
  id: number;
  code: string;
  type: string;
  value: number;
  description: string | null;
  expiresAt: string | null;
  maxRedemptions: number | null;
  moduleKey: string | null;
  isActive: boolean;
  createdAt: string;
  _count: { redemptions: number };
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

function couponValueLabel(type: string, value: number) {
  if (type === "percent_off") return `${value}% off`;
  if (type === "fixed_off")   return `KES ${value} off`;
  if (type === "free_trial")  return `${value} days free`;
  return String(value);
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <tr key={i} className="border-t border-primary/10 animate-pulse">
          {Array.from({ length: 8 }).map((__, j) => (
            <td key={j} className="px-4 py-2.5">
              <div className="h-3 bg-primary/10 rounded-sm" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

const fieldCls =
  "w-full border border-primary/20 rounded-sm px-3 py-2 text-sm bg-neutral text-neutral-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function CouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  // Create form state
  const [code,           setCode]           = useState("");
  const [type,           setType]           = useState("percent_off");
  const [value,          setValue]          = useState<number | "">("");
  const [description,    setDescription]    = useState("");
  const [expiresAt,      setExpiresAt]      = useState("");
  const [maxRedemptions, setMaxRedemptions] = useState<number | "">("");
  const [moduleKey,      setModuleKey]      = useState("any");
  const [creating,       setCreating]       = useState(false);
  const [createError,    setCreateError]    = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/super-admin/coupons");
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Failed to load coupons"); return; }
      setCoupons(Array.isArray(data) ? data : []);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || value === "") {
      setCreateError("Code and value are required");
      return;
    }
    setCreating(true);
    setCreateError(null);

    try {
      const res = await fetch("/api/super-admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          type,
          value: Number(value),
          description: description.trim() || undefined,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
          maxRedemptions: maxRedemptions !== "" ? Number(maxRedemptions) : null,
          moduleKey: moduleKey === "any" ? null : moduleKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setCreateError(data.error ?? "Error creating coupon"); return; }

      // Reset form
      setCode("");
      setValue("");
      setDescription("");
      setExpiresAt("");
      setMaxRedemptions("");
      setModuleKey("any");
      load();
    } catch {
      setCreateError("Network error");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeactivate(id: number, currentCode: string) {
    if (!window.confirm(`Deactivate coupon "${currentCode}"?`)) return;
    try {
      await fetch(`/api/super-admin/coupons/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false }),
      });
      load();
    } catch {
      // silent fail — table will refresh
    }
  }

  const valuePlaceholder =
    type === "percent_off" ? "e.g. 20 (= 20%)"
    : type === "fixed_off"  ? "e.g. 500 (= KES 500)"
    : "e.g. 30 (= 30 days)";

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-xl font-bold text-primary">Coupons</h1>
        <p className="text-xs text-neutral-text/50 mt-0.5">
          Discount and trial coupon codes
        </p>
      </div>

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error}
        </div>
      )}

      {/* ── Coupon Table ── */}
      <section className="mb-8">
        <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
          All Coupons
        </p>

        {/* Mobile coupon cards */}
        <div className="md:hidden space-y-2">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="border border-primary/10 rounded-sm p-3 animate-pulse space-y-2">
                <div className="h-3 bg-primary/10 rounded-sm w-1/3" />
                <div className="h-3 bg-primary/10 rounded-sm w-2/3" />
              </div>
            ))
          ) : coupons.length === 0 ? (
            <p className="text-sm text-neutral-text/40 text-center py-8">No coupons yet</p>
          ) : (
            coupons.map((c) => (
              <div key={c.id} className="border border-primary/15 rounded-sm p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-mono font-semibold text-primary">{c.code}</span>
                  {c.isActive ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700">Active</span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-text/50">Inactive</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs mb-2">
                  <div>
                    <span className="text-neutral-text/40">Type: </span>
                    <span className="text-neutral-text/70 capitalize">{c.type.replace(/_/g, " ")}</span>
                  </div>
                  <div>
                    <span className="text-neutral-text/40">Value: </span>
                    <span className="text-neutral-text/70">{couponValueLabel(c.type, c.value)}</span>
                  </div>
                  <div>
                    <span className="text-neutral-text/40">Module: </span>
                    <span className="text-neutral-text/70">{c.moduleKey ? c.moduleKey.replace(/_/g, " ") : "Any"}</span>
                  </div>
                  <div>
                    <span className="text-neutral-text/40">Expires: </span>
                    <span className="text-neutral-text/70">{formatDate(c.expiresAt)}</span>
                  </div>
                  <div>
                    <span className="text-neutral-text/40">Redeemed: </span>
                    <span className="text-neutral-text/70">
                      {c._count.redemptions}
                      {c.maxRedemptions != null && <span className="text-neutral-text/40"> / {c.maxRedemptions}</span>}
                    </span>
                  </div>
                </div>
                {c.isActive && (
                  <button
                    onClick={() => handleDeactivate(c.id, c.code)}
                    className="w-full text-center border border-red-200 text-red-600 text-sm px-3 py-1.5 rounded-sm hover:bg-red-50 transition-colors"
                  >
                    Deactivate
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* Desktop coupon table */}
        <div className="hidden md:block border border-primary/15 rounded-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-4 py-2.5">Code</th>
                <th className="text-left px-4 py-2.5">Type</th>
                <th className="text-left px-4 py-2.5">Value</th>
                <th className="text-left px-4 py-2.5">Module</th>
                <th className="text-left px-4 py-2.5">Expires</th>
                <th className="text-right px-4 py-2.5">Redemptions</th>
                <th className="text-left px-4 py-2.5">Active</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows />
              ) : coupons.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-neutral-text/40">
                    No coupons yet
                  </td>
                </tr>
              ) : (
                coupons.map((c) => (
                  <tr
                    key={c.id}
                    className="border-t border-primary/10 hover:bg-primary/5 transition-colors"
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold text-primary">{c.code}</td>
                    <td className="px-4 py-2.5 text-xs text-neutral-text/60 capitalize">
                      {c.type.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-2.5 text-neutral-text/70">
                      {couponValueLabel(c.type, c.value)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-neutral-text/60">
                      {c.moduleKey ? c.moduleKey.replace(/_/g, " ") : "Any"}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-neutral-text/60">
                      {formatDate(c.expiresAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-neutral-text/70">
                      {c._count.redemptions}
                      {c.maxRedemptions != null && (
                        <span className="text-neutral-text/40"> / {c.maxRedemptions}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {c.isActive ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-text/50">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {c.isActive && (
                        <button
                          onClick={() => handleDeactivate(c.id, c.code)}
                          className="border border-red-200 text-red-600 text-sm px-3 py-1.5 rounded-sm hover:bg-red-50 transition-colors"
                        >
                          Deactivate
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Create Coupon Form ── */}
      <section>
        <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">
          Create Coupon
        </p>
        <div className="border border-primary/15 rounded-sm p-4">
          {createError && (
            <div className="text-sm text-red-600 border border-red-300 bg-red-50 px-3 py-2 rounded-sm mb-4">
              {createError}
            </div>
          )}
          <form onSubmit={handleCreate}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-neutral-text mb-1">
                  Code <span className="text-accent">*</span>
                </label>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="LAUNCH20"
                  className={fieldCls}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-text mb-1">
                  Type <span className="text-accent">*</span>
                </label>
                <select value={type} onChange={(e) => setType(e.target.value)} className={fieldCls}>
                  <option value="percent_off">Percent Off</option>
                  <option value="fixed_off">Fixed Off (KES)</option>
                  <option value="free_trial">Free Trial (days)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-text mb-1">
                  Value <span className="text-accent">*</span>
                </label>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  value={value}
                  onChange={(e) => setValue(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder={valuePlaceholder}
                  className={fieldCls}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="block text-sm font-medium text-neutral-text mb-1">
                  Description <span className="text-neutral-text/40 font-normal">(optional)</span>
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Launch promo"
                  className={fieldCls}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-text mb-1">
                  Expires At <span className="text-neutral-text/40 font-normal">(optional)</span>
                </label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className={fieldCls}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-text mb-1">
                  Max Redemptions <span className="text-neutral-text/40 font-normal">(optional)</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={maxRedemptions}
                  onChange={(e) =>
                    setMaxRedemptions(e.target.value === "" ? "" : Number(e.target.value))
                  }
                  placeholder="Unlimited"
                  className={fieldCls}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-text mb-1">
                  Module
                </label>
                <select
                  value={moduleKey}
                  onChange={(e) => setModuleKey(e.target.value)}
                  className={fieldCls}
                >
                  <option value="any">Any</option>
                  <option value="dorm_management">Dorm Management</option>
                  <option value="duty_roster">Duty Roster</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={creating}
              className="bg-primary text-neutral font-semibold py-2 px-4 rounded-sm text-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
            >
              {creating ? "Creating…" : "Create Coupon"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
