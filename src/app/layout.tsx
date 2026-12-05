import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ProgressBarProvider } from "@/components/layout/ProgressBarProvider";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kigumo Bendera Dorms",
  description:
    "Boarding dorm management system for Kigumo Bendera Senior School",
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
