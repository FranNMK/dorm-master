"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface SchoolProfile {
  id: number;
  name: string;
  slug: string;
  code: string;
  motto: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  status: string;
}

export default function SchoolProfilePage() {
  const router = useRouter();
  const [school, setSchool] = useState<SchoolProfile | null>(null);
  const [name, setName] = useState("");
  const [motto, setMotto] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    fetch("/api/admin/school")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load school profile");
        return res.json() as Promise<SchoolProfile>;
      })
      .then((data) => {
        setSchool(data);
        setName(data.name ?? "");
        setMotto(data.motto ?? "");
        setAddress(data.address ?? "");
        setPhone(data.phone ?? "");
        setEmail(data.email ?? "");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load"))
      .finally(() => setLoading(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/school", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          motto: motto.trim() || null,
          address: address.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to update school profile");
        return;
      }
      setSchool(json);
      setSuccess("School profile updated.");
      router.refresh();
    } catch {
      setError("Network error while saving school profile");
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    "w-full border border-primary/20 rounded-sm px-3 py-2 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto">
        <p className="text-sm text-neutral-text/60">Loading school profile…</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-primary">School Profile</h1>
        <p className="text-xs text-neutral-text/60 mt-1">
          Manage your school&apos;s display name and contact details shown on the portal, reports, and exports.
        </p>
      </div>

      {school && (
        <div className="border border-primary/15 bg-primary/5 rounded-sm px-4 py-3 mb-6 grid grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-neutral-text/50 block">Slug</span>
            <span className="font-mono font-semibold text-primary">{school.slug}</span>
          </div>
          <div>
            <span className="text-neutral-text/50 block">Code</span>
            <span className="font-mono font-semibold text-primary">{school.code}</span>
          </div>
          <div>
            <span className="text-neutral-text/50 block">Status</span>
            <span className="uppercase font-semibold text-primary">{school.status}</span>
          </div>
        </div>
      )}

      {error && (
        <div className="border border-red-300 bg-red-50 text-red-700 text-sm px-4 py-3 rounded-sm mb-4">
          {error}
        </div>
      )}
      {success && (
        <div className="border border-green-300 bg-green-50 text-green-700 text-sm px-4 py-3 rounded-sm mb-4">
          {success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 bg-white border border-primary/10 rounded-sm p-6">
        <div>
          <label className="block text-xs font-semibold text-primary mb-1" htmlFor="school-name">
            School Name *
          </label>
          <input
            id="school-name"
            type="text"
            required
            maxLength={150}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-primary mb-1" htmlFor="school-motto">
            Motto
          </label>
          <input
            id="school-motto"
            type="text"
            maxLength={255}
            value={motto}
            onChange={(e) => setMotto(e.target.value)}
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-primary mb-1" htmlFor="school-address">
            Address
          </label>
          <input
            id="school-address"
            type="text"
            maxLength={255}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className={inputCls}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-primary mb-1" htmlFor="school-phone">
              Phone
            </label>
            <input
              id="school-phone"
              type="text"
              maxLength={50}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-primary mb-1" htmlFor="school-email">
              Email
            </label>
            <input
              id="school-email"
              type="email"
              maxLength={255}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="bg-accent text-primary text-sm font-semibold px-5 py-2 rounded-sm hover:bg-accent/90 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
