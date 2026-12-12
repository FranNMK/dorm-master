"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

// ── Helpers ──────────────────────────────────────────────────────────────────
function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const MODULE_OPTIONS = [
  { key: "dorm_management",  label: "Digital Dorm Management"         },
  { key: "duty_roster",      label: "Digital Duty Roster Management"  },
];

const fieldCls =
  "w-full border border-primary/20 rounded-sm px-3 py-2 text-sm bg-neutral text-neutral-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function NewSchoolPage() {
  const router = useRouter();

  // School fields
  const [name,          setName]          = useState("");
  const [slug,          setSlug]          = useState("");
  const [code,          setCode]          = useState("");
  const [motto,         setMotto]         = useState("");
  // Admin fields
  const [adminEmail,    setAdminEmail]    = useState("");
  const [adminName,     setAdminName]     = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showPassword,  setShowPassword]  = useState(false);
  // Config
  const [studentQuota,  setStudentQuota]  = useState(150);
  const [enabledModules, setEnabledModules] = useState<string[]>(["dorm_management"]);

  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState<string | null>(null);

  // Auto-generate slug when name changes (only while slug hasn't been manually edited)
  const [slugTouched, setSlugTouched] = useState(false);

  function handleNameChange(value: string) {
    setName(value);
    if (!slugTouched) {
      setSlug(slugify(value));
    }
  }

  function handleSlugChange(value: string) {
    setSlugTouched(true);
    setSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
  }

  function toggleModule(key: string) {
    setEnabledModules((prev) =>
      prev.includes(key) ? prev.filter((m) => m !== key) : [...prev, key]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !slug.trim() || !code.trim() || !adminEmail.trim() || !adminName.trim() || !adminPassword) {
      setError("Please fill in all required fields");
      return;
    }
    if (adminPassword.length < 8) {
      setError("Admin password must be at least 8 characters");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/super-admin/schools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim(),
          code: code.trim().toUpperCase(),
          motto: motto.trim() || undefined,
          adminEmail: adminEmail.trim(),
          adminName: adminName.trim(),
          adminPassword,
          studentQuota,
          enabledModules,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Failed to create school");
        return;
      }

      router.push(`/super-admin/schools/${data.school.id}`);
    } catch {
      setError("Network error — please try again");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-0">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Link
          href="/super-admin/schools"
          className="text-xs text-neutral-text/50 hover:text-primary transition-colors"
        >
          ← Schools
        </Link>
        <span className="text-neutral-text/20">/</span>
        <h1 className="text-xl font-bold text-primary">New School</h1>
      </div>

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-5">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* School Details */}
        <div className="border border-primary/15 rounded-sm p-4">
          <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-4">
            School Details
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-neutral-text mb-1">
                School Name <span className="text-accent">*</span>
              </label>
              <input
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Greenfields High School"
                className={fieldCls}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-text mb-1">
                Slug <span className="text-accent">*</span>
              </label>
              <input
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder="greenfields-high"
                className={fieldCls}
              />
              <p className="text-xs text-neutral-text/40 mt-0.5">Lowercase, hyphens only</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-text mb-1">
                Code <span className="text-accent">*</span>
              </label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="GHS"
                maxLength={20}
                className={fieldCls}
              />
              <p className="text-xs text-neutral-text/40 mt-0.5">Auto-uppercased</p>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-neutral-text mb-1">
                Motto <span className="text-neutral-text/40 font-normal">(optional)</span>
              </label>
              <input
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                placeholder="Excellence in all things"
                className={fieldCls}
              />
            </div>
          </div>
        </div>

        {/* Admin Account */}
        <div className="border border-primary/15 rounded-sm p-4">
          <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-4">
            Admin Account
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-text mb-1">
                Admin Name <span className="text-accent">*</span>
              </label>
              <input
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Full name"
                className={fieldCls}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-text mb-1">
                Admin Email <span className="text-accent">*</span>
              </label>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@school.ac.ke"
                className={fieldCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-neutral-text mb-1">
                Admin Password <span className="text-accent">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className={fieldCls + " pr-16"}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-text/40 hover:text-primary transition-colors"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Configuration */}
        <div className="border border-primary/15 rounded-sm p-4">
          <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-4">
            Configuration
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-text mb-1">
                Student Quota <span className="text-accent">*</span>
              </label>
              <input
                type="number"
                min={1}
                value={studentQuota}
                onChange={(e) => setStudentQuota(Number(e.target.value))}
                className={fieldCls}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-text mb-2">
                Enabled Modules
              </label>
              <div className="space-y-2">
                {MODULE_OPTIONS.map((mod) => (
                  <label key={mod.key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enabledModules.includes(mod.key)}
                      onChange={() => toggleModule(mod.key)}
                      className="accent-primary"
                    />
                    <span className="text-sm text-neutral-text">{mod.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto bg-primary text-neutral font-semibold py-2 px-4 rounded-sm text-sm hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {saving ? "Creating…" : "Create School"}
          </button>
          <Link
            href="/super-admin/schools"
            className="w-full sm:w-auto text-center border border-primary/20 text-primary text-sm px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors flex items-center justify-center"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
