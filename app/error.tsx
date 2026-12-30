"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[soai] Unexpected error:", error);
  }, [error]);

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-black px-6 py-32 text-ink">
      <div className="max-w-xl text-center">
        <p className="eyebrow">Something went wrong</p>
        <h1 className="mt-6 text-[clamp(36px,5.6vw,68px)] leading-[0.98] font-semibold tracking-[-0.04em]">
          The library hit a <em className="font-normal">rough edge.</em>
        </h1>
        <p className="mx-auto mt-6 max-w-sm text-[14px] leading-relaxed text-dim">
          An unexpected error stopped this page from loading. Try again, or go back to the home page.
        </p>
        <div className="mt-9 flex items-center justify-center gap-6 text-[13px]">
          <button type="button" onClick={reset} className="nav-link cursor-pointer" data-active="true">
            Try again
          </button>
          <Link href="/" className="nav-link">
            Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}
