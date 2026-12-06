import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ProgressBarProvider } from "@/components/layout/ProgressBarProvider";
import { brandConfig } from "@/config/brand";
import { getSchoolConfig } from "@/config/school";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-inter",
  display: "swap",
});

const school = getSchoolConfig();

export const metadata: Metadata = {
  title: {
    default: brandConfig.displayName,
    template: `%s — ${brandConfig.displayName}`,
  },
  description: `${brandConfig.displayName} — ${brandConfig.tagline}. Pilot school: ${school.schoolName}.`,
  openGraph: {
    title: brandConfig.displayName,
    description: `${brandConfig.tagline}. Pilot school: ${school.schoolName}.`,
    siteName: brandConfig.displayName,
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans bg-neutral text-neutral-text antialiased">
        <ProgressBarProvider>{children}</ProgressBarProvider>
      </body>
    </html>
  );
}
