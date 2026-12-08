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
  metadataBase: new URL(process.env.APP_BASE_URL ?? "http://localhost:3000"),
  title: {
    default: brandConfig.displayName,
    template: `%s — ${brandConfig.displayName}`,
  },
  description: `${brandConfig.displayName} — ${brandConfig.tagline}. Pilot school: ${school.schoolName}.`,
  icons: {
    apple: [{ url: brandConfig.logos.appleTouchIcon, sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: brandConfig.displayName,
    description: `${brandConfig.tagline}. Pilot school: ${school.schoolName}.`,
    siteName: brandConfig.displayName,
    type: "website",
    images: [
      {
        url: brandConfig.logos.ogImage,
        width: 1200,
        height: 630,
        alt: `${brandConfig.displayName} — ${brandConfig.tagline}`,
      },
    ],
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
