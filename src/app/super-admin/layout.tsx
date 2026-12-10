import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { UserRole } from "@prisma/client";

export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session || session.role !== UserRole.super_admin) {
    redirect("/login");
  }

  const navLinks = [
    { href: "/super-admin",         label: "Dashboard"  },
    { href: "/super-admin/schools",  label: "Schools"    },
    { href: "/super-admin/audit",    label: "Audit Log"  },
    { href: "/super-admin/coupons",  label: "Coupons"    },
  ];

  return (
    <div className="min-h-screen bg-neutral flex">
      {/* Sidebar */}
      <aside className="w-56 border-r border-primary/15 bg-neutral flex flex-col shrink-0">
        <div className="p-4 border-b border-primary/15">
          <p className="text-xs font-bold text-primary uppercase tracking-widest">Dorm-Master</p>
          <p className="text-xs text-neutral-text/50 mt-0.5">Platform Admin</p>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="block px-3 py-2 rounded-sm text-sm text-neutral-text/70 hover:bg-primary/5 hover:text-primary transition-colors"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="p-3 border-t border-primary/15">
          <p className="text-xs text-neutral-text/50 truncate">{session.email}</p>
          <form action="/api/auth/logout" method="POST">
            <button type="submit" className="text-xs text-neutral-text/40 hover:text-primary mt-1 transition-colors">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 p-6 overflow-auto">
        {children}
      </main>
    </div>
  );
}
