import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "WorldBranch: review what your AI agent tried to change before it touches production", template: "%s · WorldBranch" },
  description: "Open-source effect-isolation runtime for AI agents. Run against a branch of your SQLite data, files and outbound HTTP, review a signed Effect Diff, and promote only the side effects you approve.",
  icons: { icon: "/icon.svg" }
};

export const viewport: Viewport = { themeColor: "#0b0f1e", width: "device-width", initialScale: 1 };

/** Rendered per request so the proxy's CSP nonce reaches Next.js scripts. */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
