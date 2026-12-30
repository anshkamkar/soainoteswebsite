import Link from "next/link";
import Nav from "@/components/Nav";

export default function NotFound() {
  return (
    <>
      <Nav />
      <main className="relative flex min-h-screen items-center justify-center px-6 py-32">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_30%,rgba(120,130,220,0.10),transparent_70%)]" />
        <div className="relative max-w-xl text-center">
          <p className="eyebrow">404 — Not found</p>
          <h1 className="mt-6 text-[clamp(40px,6vw,76px)] leading-[0.95] font-semibold tracking-[-0.04em]">
            This page slipped <em className="font-normal">out of the library.</em>
          </h1>
          <p className="mx-auto mt-6 max-w-sm text-[14px] leading-relaxed text-dim">
            The notebook or page you asked for does not exist, or it was moved in Google Drive.
          </p>
          <div className="mt-9 flex items-center justify-center gap-6 text-[13px]">
            <Link href="/" className="nav-link" data-active="true">
              Back to home
            </Link>
            <Link href="/#library" className="nav-link">
              Browse notebooks
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
