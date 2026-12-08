import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSessionRole, getTenantContext } from "@/lib/auth";
import { getCurrentSchool } from "@/lib/school";
import { brandConfig } from "@/config/brand";
import { DashboardLayoutClient } from "@/components/layout/DashboardLayoutClient";
import { UserRole } from "@prisma/client";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const role = await getSessionRole();

  if (role === UserRole.unassigned) {
    redirect("/dashboard/unauthorized");
  }

  const ctx = await getTenantContext();
  if (!ctx) {
    redirect("/login");
  }

  const school = await getCurrentSchool(ctx.schoolId);

  return (
    <DashboardLayoutClient
      userEmail={session.email}
      userName={session.name}
      userRole={role}
      schoolName={school?.name ?? brandConfig.name}
      schoolCode={school?.code ?? brandConfig.shortName}
    >
      {children}
    </DashboardLayoutClient>
  );
}
