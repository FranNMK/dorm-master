"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { brandConfig } from "@/config/brand";
import { getSchoolConfig } from "@/config/school";
import {
  PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from "recharts";

// ── Types ─────────────────────────────────────────────────────────────────
interface PerDorm {
  dormCode: string;
  dName: string;
  totalBeds: number;
  occupiedBeds: number;
  unoccupiedBeds: number;
  bedsForRepair: number;
}
interface PerClass {
  cClass: string;
  studentCount: number;
  assignedCount: number;
}
interface DormOption { dormCode: string; dName: string }
interface YearOption { yearId: number; label: string; isCurrent: boolean }
interface AnalyticsData {
  perDorm: PerDorm[];
  perClass: PerClass[];
  dorms: DormOption[];
  years: YearOption[];
}

// ── Chart colours ─────────────────────────────────────────────────────────
const COLOR_OCCUPIED   = "#14213d";
const COLOR_UNOCCUPIED = "#fca311";
const COLOR_REPAIR     = "#ef4444";
const BAR_COLORS       = ["#14213d", "#fca311", "#64748b", "#22c55e", "#a855f7", "#06b6d4", "#f97316"];

// ── Menu cards (identical to old dashboard) ───────────────────────────────
interface MenuCard { href: string; title: string; description: string; adminOnly?: boolean; icon: string }
const MENU_CARDS: MenuCard[] = [
  { href: "/dashboard/students",             title: "Students",         description: "Add, edit, and search student records",           icon: "👤" },
  { href: "/dashboard/dorms",                title: "Dormitories",      description: "Manage dorm buildings and patrons",               icon: "🏠" },
  { href: "/dashboard/cubes",                title: "Cubes",            description: "Manage cube sections within dorms",               icon: "📦" },
  { href: "/dashboard/beds",                 title: "Beds",             description: "Manage individual beds and repair status",        icon: "🛏️" },
  { href: "/dashboard/allocation",           title: "Bed Allocation",   description: "Assign and un-assign students to beds",           icon: "🔑" },
  { href: "/dashboard/secretaries",          title: "Dorm Secretaries", description: "Assign dorm secretary roles to students",         icon: "📋" },
  { href: "/dashboard/cleaners",             title: "Dorm Cleaners",    description: "Assign dorm cleaner roles to students",           icon: "🧹" },
  { href: "/dashboard/reports",              title: "Reports",          description: "View, print, and export all dorm reports",        icon: "📊" },
  { href: "/dashboard/admin/academic-years", title: "Academic Years",   description: "Add, rename, and set the current academic year",  icon: "📅", adminOnly: true },
  { href: "/dashboard/admin/promote",        title: "Promote Students", description: "Bulk-advance students to the next class",         icon: "⬆️",  adminOnly: true },
  { href: "/dashboard/admin/demote",         title: "Demote Students",  description: "Bulk-reverse students to a previous class",       icon: "⬇️",  adminOnly: true },
  { href: "/dashboard/admin/archive",        title: "Archive Students", description: "Soft-remove students from active lists",          icon: "📁", adminOnly: true },
  { href: "/dashboard/admin/users",          title: "User Management",  description: "Manage staff accounts and role assignments",      icon: "👥", adminOnly: true },
  { href: "/dashboard/admin/audit",          title: "Audit Log",        description: "View history of all admin actions",               icon: "📜", adminOnly: true },
];

// ── Stat card ─────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, accent }: { label: string; value: number | string; sub?: string; accent?: boolean }) {
  return (
    <div className={`border rounded-sm p-4 ${accent ? "border-accent bg-accent/5" : "border-primary/20 bg-neutral"}`}>
      <p className="text-xs text-neutral-text/50 uppercase tracking-wide font-semibold">{label}</p>
      <p className={`text-3xl font-bold mt-1 ${accent ? "text-primary" : "text-primary"}`}>{value}</p>
      {sub && <p className="text-xs text-neutral-text/40 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────
function AnalyticsSkeleton() {
  return (
    <div className="animate-pulse space-y-4 mb-10">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="border border-primary/10 rounded-sm p-4 h-20 bg-primary/5" />
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="border border-primary/10 rounded-sm h-56 bg-primary/5" />
        <div className="border border-primary/10 rounded-sm h-56 bg-primary/5" />
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterClass, setFilterClass] = useState("");
  const [filterDorm,  setFilterDorm]  = useState("");

  // We read userName/role from a hidden meta div injected by the layout
  // (the layout is still a server component that passes props to DashboardLayoutClient)
  // For the welcome text we just use a simple greeting.

  useEffect(() => {
    fetch("/api/analytics")
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // ── Derived / filtered data ──────────────────────────────────────────────
  const filteredDorms = useMemo(() => {
    if (!data) return [];
    return filterDorm ? data.perDorm.filter((d) => d.dormCode === filterDorm) : data.perDorm;
  }, [data, filterDorm]);

  const filteredClasses = useMemo(() => {
    if (!data) return [];
    return filterClass ? data.perClass.filter((c) => c.cClass === filterClass) : data.perClass;
  }, [data, filterClass]);

  const kpi = useMemo(() => ({
    totalStudents:  filteredClasses.reduce((s, c) => s + c.studentCount, 0),
    assignedStudents: filteredClasses.reduce((s, c) => s + c.assignedCount, 0),
    totalBeds:      filteredDorms.reduce((s, d) => s + d.totalBeds, 0),
    occupiedBeds:   filteredDorms.reduce((s, d) => s + d.occupiedBeds, 0),
    unoccupiedBeds: filteredDorms.reduce((s, d) => s + d.unoccupiedBeds, 0),
    bedsForRepair:  filteredDorms.reduce((s, d) => s + d.bedsForRepair, 0),
  }), [filteredDorms, filteredClasses]);

  const occupancyPct = kpi.totalBeds > 0 ? Math.round((kpi.occupiedBeds / kpi.totalBeds) * 100) : 0;

  const pieData = [
    { name: "Occupied",   value: kpi.occupiedBeds },
    { name: "Unoccupied", value: kpi.unoccupiedBeds },
  ];

  const barData = filteredDorms.map((d) => ({
    name: d.dName.length > 12 ? d.dName.slice(0, 12) + "…" : d.dName,
    fullName: d.dName,
    Occupied:   d.occupiedBeds,
    Unoccupied: d.unoccupiedBeds,
    Repair:     d.bedsForRepair,
  }));

  const classBarData = filteredClasses.map((c) => ({
    name: c.cClass,
    Students:  c.studentCount,
    Assigned:  c.assignedCount,
    Unassigned: c.studentCount - c.assignedCount,
  }));

  const CLASS_OPTIONS = ["F3", "F4", "G10", "G11", "G12"];
  const selectCls = "border border-primary/20 rounded-sm px-3 py-1.5 text-sm bg-neutral focus:outline-none focus-visible:ring-2 focus-visible:ring-accent text-neutral-text";

  // Figure out if admin from role-badge in header (not available here directly)
  // We render all cards; the layout hides admin links if the user isn't admin
  // by checking against the session role at the layout level.
  // Here we use a data-fetch trick: show all cards and let the server 403 if needed.
  // For the dashboard card list we show all since the layout handles auth.
  const dataCards  = MENU_CARDS.filter((c) => !c.adminOnly && c.href !== "/dashboard/reports");
  const reportCard = MENU_CARDS.filter((c) => c.href === "/dashboard/reports");
  const adminCards = MENU_CARDS.filter((c) => c.adminOnly);
  const school = getSchoolConfig();

  return (
    <div className="max-w-6xl mx-auto">
      {/* ── Header ── */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-primary">Dashboard</h1>
        <p className="text-neutral-text/70 mt-1 text-sm">
          {school.schoolName} &middot; {brandConfig.displayName}
        </p>
      </div>

      {/* ── Analytics section ── */}
      <section className="mb-10">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h2 className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider">Overview</h2>
          <div className="flex gap-2 flex-wrap">
            {/* Class filter */}
            <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)} className={selectCls}>
              <option value="">All Classes</option>
              {CLASS_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {/* Dorm filter */}
            <select value={filterDorm} onChange={(e) => setFilterDorm(e.target.value)} className={selectCls}>
              <option value="">All Dorms</option>
              {(data?.dorms ?? []).map((d) => <option key={d.dormCode} value={d.dormCode}>{d.dName}</option>)}
            </select>
            {(filterClass || filterDorm) && (
              <button onClick={() => { setFilterClass(""); setFilterDorm(""); }}
                className="text-xs border border-primary/20 px-3 py-1.5 rounded-sm hover:bg-primary/5 transition-colors">
                Clear filters
              </button>
            )}
          </div>
        </div>

        {loading ? <AnalyticsSkeleton /> : (
          <>
            {/* ── KPI cards ── */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
              <StatCard label="Students"       value={kpi.totalStudents}    sub={`${kpi.assignedStudents} assigned`} />
              <StatCard label="Total Beds"     value={kpi.totalBeds} />
              <StatCard label="Occupied"       value={kpi.occupiedBeds}     sub={`${occupancyPct}% occupancy`} accent />
              <StatCard label="Unoccupied"     value={kpi.unoccupiedBeds} />
              <StatCard label="Need Repair"    value={kpi.bedsForRepair} />
              <StatCard label="Occupancy"      value={`${occupancyPct}%`}   sub={`${kpi.occupiedBeds}/${kpi.totalBeds} beds`} />
            </div>

            {/* ── Charts row ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              {/* Pie: overall occupancy */}
              <div className="border border-primary/15 rounded-sm p-4">
                <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wide mb-3">Bed Occupancy</p>
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={85} dataKey="value" label={(props: any) => `${props.name ?? ""} ${(((props.percent as number) ?? 0) * 100).toFixed(0)}%`} labelLine={false}>
                      <Cell fill={COLOR_OCCUPIED} />
                      <Cell fill={COLOR_UNOCCUPIED} />
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Bar: occupied vs unoccupied per dorm */}
              <div className="border border-primary/15 rounded-sm p-4">
                <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wide mb-3">Beds Per Dorm</p>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={barData} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    <Tooltip labelFormatter={((l: unknown, p: unknown[]) => (p as any)[0]?.payload?.fullName ?? l) as any} />
                    <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Occupied"   fill={COLOR_OCCUPIED}   radius={[2, 2, 0, 0]} />
                    <Bar dataKey="Unoccupied" fill={COLOR_UNOCCUPIED} radius={[2, 2, 0, 0]} />
                    <Bar dataKey="Repair"     fill={COLOR_REPAIR}     radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Bar: students per class */}
            <div className="border border-primary/15 rounded-sm p-4 mb-6">
              <p className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wide mb-3">Students Per Class</p>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={classBarData} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Students"  fill={BAR_COLORS[0]} radius={[2, 2, 0, 0]} />
                  <Bar dataKey="Assigned"  fill={BAR_COLORS[1]} radius={[2, 2, 0, 0]} />
                  <Bar dataKey="Unassigned" fill={BAR_COLORS[2]} radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Per-dorm breakdown table */}
            <div className="border border-primary/15 rounded-sm overflow-hidden mb-2">
              <table className="w-full text-sm">
                <thead className="bg-primary text-neutral text-xs uppercase tracking-wide">
                  <tr>
                    <th className="text-left px-4 py-2.5">Dormitory</th>
                    <th className="text-right px-4 py-2.5">Total Beds</th>
                    <th className="text-right px-4 py-2.5">Occupied</th>
                    <th className="text-right px-4 py-2.5">Unoccupied</th>
                    <th className="text-right px-4 py-2.5">Need Repair</th>
                    <th className="text-right px-4 py-2.5">Occupancy</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDorms.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-neutral-text/40">No dormitories found</td></tr>
                  ) : filteredDorms.map((d) => {
                    const pct = d.totalBeds > 0 ? Math.round((d.occupiedBeds / d.totalBeds) * 100) : 0;
                    return (
                      <tr key={d.dormCode} className="border-t border-primary/10 hover:bg-primary/5 transition-colors">
                        <td className="px-4 py-2.5 font-medium text-primary">{d.dName}</td>
                        <td className="px-4 py-2.5 text-right">{d.totalBeds}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-primary">{d.occupiedBeds}</td>
                        <td className="px-4 py-2.5 text-right text-neutral-text/70">{d.unoccupiedBeds}</td>
                        <td className="px-4 py-2.5 text-right">
                          {d.bedsForRepair > 0
                            ? <span className="text-red-600 font-semibold">{d.bedsForRepair}</span>
                            : <span className="text-neutral-text/30">—</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-20 bg-primary/10 rounded-full h-1.5 hidden sm:block">
                              <div className="bg-accent h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-xs font-semibold">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* ── Menu cards ── */}
      <section className="mb-8">
        <h2 className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">Data Entry &amp; Search</h2>
        <MenuGrid cards={dataCards} />
      </section>
      <section className="mb-8">
        <h2 className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">Reports &amp; Export</h2>
        <MenuGrid cards={reportCard} />
      </section>
      <section className="mb-8">
        <h2 className="text-xs font-semibold text-neutral-text/50 uppercase tracking-wider mb-3">Admin Actions</h2>
        <MenuGrid cards={adminCards} />
      </section>
    </div>
  );
}

function MenuGrid({ cards }: { cards: MenuCard[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {cards.map((card) => (
        <Link key={card.href} href={card.href}
          className="block border border-primary/20 bg-neutral p-4 rounded-sm hover:border-accent hover:bg-accent/5 transition-colors group">
          <div className="flex items-start gap-3">
            <span className="text-2xl leading-none mt-0.5" aria-hidden>{card.icon}</span>
            <div>
              <p className="font-semibold text-primary group-hover:text-primary text-sm">{card.title}</p>
              <p className="text-xs text-neutral-text/60 mt-0.5">{card.description}</p>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
