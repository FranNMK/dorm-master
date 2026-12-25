"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { LogoutModal } from "./LogoutModal";
import { SchoolProvider } from "./SchoolContext";
import { brandConfig } from "@/config/brand";
import { blockNavigationIfUnsaved } from "@/lib/unsaved-changes";

interface NavItem {
  href: string;
  label: string;
  abbr: string;      // 2-char abbreviation shown when sidebar is collapsed
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard",                      label: "Dashboard",          abbr: "DB" },
  { href: "/dashboard/students",             label: "Students",           abbr: "ST" },
  { href: "/dashboard/dorms",                label: "Dormitories",        abbr: "DO" },
  { href: "/dashboard/cubes",                label: "Cubes",              abbr: "CU" },
  { href: "/dashboard/beds",                 label: "Beds",               abbr: "BD" },
  { href: "/dashboard/allocation",           label: "Bed Allocation",     abbr: "AL" },
  { href: "/dashboard/secretaries",          label: "Dorm Secretaries",   abbr: "SE" },
  { href: "/dashboard/prefects",             label: "Prefects",           abbr: "PF" },
  { href: "/dashboard/cleaning-areas",       label: "Cleaning Areas",     abbr: "CA" },
  { href: "/dashboard/cleaners",             label: "Cleaners",           abbr: "CL" },
  { href: "/dashboard/reports",              label: "Reports",            abbr: "RE" },
  { href: "/dashboard/admin/academic-years", label: "Academic Years",     abbr: "AY", adminOnly: true },
  { href: "/dashboard/admin/promote",        label: "Promote Students",   abbr: "PR", adminOnly: true },
  { href: "/dashboard/admin/demote",         label: "Demote Students",    abbr: "DM", adminOnly: true },
  { href: "/dashboard/admin/archive",        label: "Archive Students",   abbr: "AR", adminOnly: true },
  { href: "/dashboard/admin/users",          label: "User Management",    abbr: "UM", adminOnly: true },
  { href: "/dashboard/admin/school",         label: "School Profile",     abbr: "SP", adminOnly: true },
  { href: "/dashboard/admin/audit",          label: "Audit Log",          abbr: "AU", adminOnly: true },
];

const STORAGE_KEY = "dorm_master_sidebar_collapsed";

interface DashboardLayoutClientProps {
  children: React.ReactNode;
  userEmail: string;
  userName: string;
  userRole: string;
  schoolName?: string;
  schoolCode?: string;
}

export function DashboardLayoutClient({
  children,
  userEmail,
  userName,
  userRole,
  schoolName = brandConfig.name,
  schoolCode = brandConfig.shortName,
}: DashboardLayoutClientProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const isAdmin = userRole === "admin";

  // Persist sidebar collapsed state across page refreshes
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "true") setCollapsed(true);
  }, []);

  function toggleCollapse() {
    setCollapsed((v) => {
      localStorage.setItem(STORAGE_KEY, String(!v));
      return !v;
    });
  }

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  return (
    <SchoolProvider value={{ schoolName, schoolCode, userName: userName || userEmail }}>
    <div className="h-screen flex flex-col bg-neutral overflow-hidden print:h-auto print:overflow-visible">
      {/* ── Top bar ── */}
      <header className="bg-primary text-neutral h-14 flex items-center px-4 gap-4 flex-shrink-0">
        {/* Mobile hamburger */}
        <button
          className="md:hidden p-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          onClick={() => setSidebarOpen((v) => !v)}
          aria-label="Toggle navigation"
        >
          <span className="block w-5 h-0.5 bg-neutral mb-1" />
          <span className="block w-5 h-0.5 bg-neutral mb-1" />
          <span className="block w-5 h-0.5 bg-neutral" />
        </button>

        <span className="font-bold text-base tracking-wide flex-1 truncate">
          {collapsed ? schoolCode : schoolName}
        </span>

        <div className="flex items-center gap-3">
          <span className="hidden sm:block text-sm text-neutral/80 truncate max-w-[180px]">
            {userName || userEmail}
          </span>
          <span className="hidden sm:inline-block bg-accent text-primary text-xs font-semibold px-2 py-0.5 rounded-sm uppercase">
            {userRole.replace("_", " ")}
          </span>
          <button
            onClick={() => setShowLogoutModal(true)}
            className="text-sm bg-neutral/10 hover:bg-neutral/20 text-neutral px-3 py-1 rounded-sm transition-colors cursor-pointer"
          >
            Logout
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 print:block print:h-auto">
        {/* Sidebar overlay on mobile */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-primary/60 md:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`
            fixed md:relative z-30 top-14 md:top-0 left-0 bottom-0
            bg-primary text-neutral flex flex-col flex-shrink-0
            transform transition-all duration-200
            ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}
            md:translate-x-0 md:flex md:h-full
            ${collapsed ? "w-12" : "w-64"}
          `}
        >
          {/* Collapse toggle — desktop only */}
          <button
            onClick={toggleCollapse}
            className="hidden md:flex items-center justify-center h-10 mt-2 mx-2 rounded-sm text-neutral/60 hover:text-neutral hover:bg-neutral/10 transition-colors flex-shrink-0"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              // chevron right (expand)
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            ) : (
              // chevron left (collapse)
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            )}
          </button>

          <nav className="flex-1 overflow-y-auto py-2">
            <ul className="space-y-0.5 px-2">
              {visibleNav.map((item) => {
                const isActive =
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={(e) => {
                        // Refuse to leave a page that holds unsaved mass-entry rows.
                        if (!isActive && blockNavigationIfUnsaved()) {
                          e.preventDefault();
                          return;
                        }
                        setSidebarOpen(false);
                      }}
                      title={collapsed ? item.label : undefined}
                      className={`
                        flex items-center rounded-sm text-sm font-medium
                        transition-colors
                        ${collapsed ? "justify-center px-0 py-2.5" : "px-3 py-2"}
                        ${isActive
                          ? "bg-accent text-primary"
                          : "text-neutral/80 hover:bg-neutral/10 hover:text-neutral"
                        }
                      `}
                    >
                      {collapsed ? (
                        <span className="text-xs font-bold tracking-tight">{item.abbr}</span>
                      ) : (
                        item.label
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            {isAdmin && !collapsed && (
              <div className="mt-4 px-4">
                <p className="text-xs font-semibold text-neutral/40 uppercase tracking-wider mb-1">
                  Admin
                </p>
              </div>
            )}
          </nav>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 print:overflow-visible print:h-auto">{children}</main>
      </div>

      {/* Logout confirmation modal */}
      {showLogoutModal && (
        <LogoutModal onCancel={() => setShowLogoutModal(false)} />
      )}
    </div>
    </SchoolProvider>
  );
}
