import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "CCMGS", template: "%s · CCMGS" },
  description: "Campus Club Management & Governance System",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground antialiased">{children}</body>
    </html>
  );
}
