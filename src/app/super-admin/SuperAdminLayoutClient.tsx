"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogoutModal } from "@/components/layout/LogoutModal";

interface Props {
  children: React.ReactNode;
  email: string;
  name: string;
}

const NAV_LINKS = [
  { href: "/super-admin",          label: "Dashboard" },
  { href: "/super-admin/schools",  label: "Schools"   },
  { href: "/super-admin/audit",    label: "Audit Log" },
  { href: "/super-admin/coupons",  label: "Coupons"   },
];

export function SuperAdminLayoutClient({ children, email, name }: Props) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  return (
    <>
      <div className="h-screen flex flex-col bg-neutral overflow-hidden">
        {/* ── Top header ── */}
        <header className="bg-primary text-neutral h-14 flex items-center px-4 gap-3 flex-shrink-0 z-10">
          {/* Hamburger — mobile only */}
          <button
            className="md:hidden p-1.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            <span className="block w-5 h-0.5 bg-neutral mb-1" />
            <span className="block w-5 h-0.5 bg-neutral mb-1" />
            <span className="block w-5 h-0.5 bg-neutral" />
          </button>

          {/* Brand */}
          <div className="flex-1 min-w-0">
            <span className="font-bold text-sm tracking-wide">Dorm-Master</span>
            <span className="hidden sm:inline text-neutral/50 text-xs ml-2">Platform Admin</span>
          </div>

          {/* Right side — desktop: name + badge; mobile: just logout */}
          <span className="hidden sm:block text-xs text-neutral/70 truncate max-w-[180px]">
            {name || email}
          </span>
          <span className="hidden sm:inline-block bg-accent/20 text-accent text-xs font-semibold px-2 py-0.5 rounded-sm uppercase">
            Super Admin
          </span>
          <button
            onClick={() => setShowLogoutModal(true)}
            className="text-sm bg-neutral/10 hover:bg-neutral/20 text-neutral px-3 py-1 rounded-sm transition-colors"
          >
            Logout
          </button>
        </header>

        <div className="flex flex-1 min-h-0">
          {/* Overlay — mobile only */}
          {sidebarOpen && (
            <div
              className="fixed inset-0 z-20 bg-primary/60 md:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          {/* ── Sidebar ── */}
          <aside
            className={`
              fixed md:relative z-30 top-14 md:top-0 left-0 bottom-0
              w-56 bg-neutral border-r border-primary/15 flex flex-col flex-shrink-0
              transform transition-transform duration-200
              ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}
              md:translate-x-0
            `}
          >
            {/* Nav */}
            <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
              {NAV_LINKS.map((link) => {
                const isActive =
                  link.href === "/super-admin"
                    ? pathname === "/super-admin"
                    : pathname.startsWith(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setSidebarOpen(false)}
                    className={`
                      block px-3 py-2 rounded-sm text-sm font-medium transition-colors
                      ${isActive
                        ? "bg-primary/10 text-primary font-semibold"
                        : "text-neutral-text/70 hover:bg-primary/5 hover:text-primary"
                      }
                    `}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>

            {/* Footer — email + sign out */}
            <div className="p-3 border-t border-primary/15 space-y-1">
              <p className="text-xs text-neutral-text/50 truncate">{email}</p>
              <button
                onClick={() => { setSidebarOpen(false); setShowLogoutModal(true); }}
                className="text-xs text-neutral-text/40 hover:text-primary transition-colors"
              >
                Sign out
              </button>
            </div>
          </aside>

          {/* ── Main content ── */}
          <main className="flex-1 overflow-y-auto p-4 md:p-6">
            {children}
          </main>
        </div>
      </div>

      {/* Logout confirmation modal */}
      {showLogoutModal && (
        <LogoutModal onCancel={() => setShowLogoutModal(false)} />
      )}
    </>
  );
}
