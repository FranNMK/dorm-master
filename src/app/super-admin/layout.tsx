import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { UserRole } from "@prisma/client";
import { SuperAdminLayoutClient } from "./SuperAdminLayoutClient";

export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session || session.role !== UserRole.super_admin) {
    redirect("/login");
  }

  return (
    <SuperAdminLayoutClient email={session.email} name={session.name}>
      {children}
    </SuperAdminLayoutClient>
  );
}
