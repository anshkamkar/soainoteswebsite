import type { Metadata, Viewport } from "next";
import "./globals.css";
import { NotebookTransitionProvider } from "@/components/NotebookTransition";

export const metadata: Metadata = {
  title: {
    default: "SOAI Notes Hub — Everything you need in one place",
    template: "%s — SOAI Notes Hub",
  },
  description:
    "An interactive 3D library of SOAI lecture notes, slides and question papers, pulled live from Google Drive.",
  applicationName: "SOAI Notes Hub",
  keywords: ["SOAI", "notes", "university notes", "question papers", "lecture slides", "semester"],
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-black font-sans text-ink antialiased">
        <NotebookTransitionProvider>{children}</NotebookTransitionProvider>
      </body>
    </html>
  );
}
