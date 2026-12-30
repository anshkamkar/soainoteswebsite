"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavProps {
  /** When provided, "Search" opens the in-page search overlay instead of routing. */
  onSearch?: () => void;
  /** When provided, "Notebooks" scrolls the home page to the library instead of routing. */
  onNotebooks?: () => void;
  /** Hide the nav on home before the hero scrolls away. */
  className?: string;
}

function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 1.6c.7 5.9 4.5 9.7 10.4 10.4-5.9.7-9.7 4.5-10.4 10.4C11.3 16.5 7.5 12.7 1.6 12 7.5 11.3 11.3 7.5 12 1.6Z" />
    </svg>
  );
}

export default function Nav({ onSearch, onNotebooks, className = "" }: NavProps) {
  const pathname = usePathname();

  return (
    <header className={`pointer-events-none fixed inset-x-0 top-0 z-50 ${className}`}>
      <nav
        aria-label="Main"
        className="flex items-center justify-between px-6 py-5 md:px-8 md:py-7"
      >
        <Link
          href="/"
          aria-label="SOAI Notes Hub — home"
          className="pointer-events-auto flex items-center gap-2.5 text-ink"
        >
          <Sparkle className="h-3 w-3 text-ink" />
          <span className="text-[13px] font-medium uppercase tracking-[0.24em]">SOAI</span>
          <span className="hidden text-[12px] tracking-[0.02em] text-dim sm:inline">Notes Hub</span>
        </Link>

        <div className="pointer-events-auto flex items-center gap-6 text-[13px] md:gap-9">
          {onNotebooks ? (
            <button type="button" onClick={onNotebooks} className="nav-link cursor-pointer">
              Notebooks
            </button>
          ) : (
            <Link
              href="/#library"
              className="nav-link"
              data-active={pathname.startsWith("/subjects") ? "true" : undefined}
            >
              Notebooks
            </Link>
          )}

          {onSearch ? (
            <button type="button" onClick={onSearch} className="nav-link cursor-pointer">
              Search
              <span className="ml-1.5 hidden font-sans text-[10px] tracking-normal text-faint lg:inline">
                ⌘K
              </span>
            </button>
          ) : (
            <Link href="/search" className="nav-link" data-active={pathname === "/search" ? "true" : undefined}>
              Search
            </Link>
          )}

          <Link href="/about" className="nav-link" data-active={pathname === "/about" ? "true" : undefined}>
            About
          </Link>
        </div>
      </nav>
    </header>
  );
}
