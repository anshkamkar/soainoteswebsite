import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="relative z-10 mt-24 border-t border-hair">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 text-[12px] text-faint md:flex-row md:items-center md:justify-between md:px-8">
        <p>SOAI Notes Hub — lecture notes, slides and papers, live from Google Drive.</p>
        <nav aria-label="Footer" className="flex items-center gap-6">
          <Link href="/" className="nav-link">
            Home
          </Link>
          <Link href="/#library" className="nav-link">
            Notebooks
          </Link>
          <Link href="/search" className="nav-link">
            Search
          </Link>
          <Link href="/about" className="nav-link">
            About
          </Link>
        </nav>
      </div>
    </footer>
  );
}
