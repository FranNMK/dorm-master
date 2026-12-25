import type { Metadata } from "next";
import "./globals.css";
import { ProgressBarProvider } from "@/components/layout/ProgressBarProvider";
import { SavingProvider } from "@/components/layout/SavingProvider";
import { brandConfig } from "@/config/brand";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_BASE_URL ?? "http://localhost:3000"),
  title: {
    default: brandConfig.displayName,
    template: `%s — ${brandConfig.displayName}`,
  },
  description: `${brandConfig.displayName} — ${brandConfig.tagline}.`,
  icons: {
    apple: [{ url: brandConfig.logos.appleTouchIcon, sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: brandConfig.displayName,
    description: `${brandConfig.tagline}.`,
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
    <html lang="en">
      <body className="font-sans bg-neutral text-neutral-text antialiased">
        <ProgressBarProvider>
          <SavingProvider>{children}</SavingProvider>
        </ProgressBarProvider>
      </body>
    </html>
  );
}
