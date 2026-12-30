import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import SiteFooter from "@/components/SiteFooter";
import { getLibrary } from "@/lib/library";
import { formatDate } from "@/lib/format";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "About",
  description: "How the SOAI Notes Hub works: a live 3D library on top of the SOAI MATERIAL Google Drive folder.",
};

const DRIVE_FOLDER_URL = "https://drive.google.com/drive/folders/186fxyuGl_kNW9ogLg_B7_fXepHrVATSJ";

export default async function AboutPage() {
  const { data, error } = await getLibrary();
  const usingApi = data.source === "google-drive-api";

  return (
    <>
      <Nav />
      <main className="relative min-h-screen overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] bg-[radial-gradient(58%_58%_at_70%_0%,rgba(124,140,255,0.11),transparent_70%)]"
        />

        <div className="relative mx-auto w-full max-w-3xl px-6 pt-32 pb-10 md:px-8 md:pt-40">
          <p className="eyebrow">About</p>
          <h1 className="mt-5 text-[clamp(38px,5.6vw,72px)] leading-[0.95] font-semibold tracking-[-0.04em] text-ink">
            A library built from <em className="font-normal">the source.</em>
          </h1>
          <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-dim">
            SOAI Notes Hub turns the SOAI MATERIAL Google Drive folder into an interactive 3D
            library. Every notebook, slide deck and question paper is read from Drive — nothing is
            typed in by hand, and nothing is stored in the repository.
          </p>

          <dl className="mt-10 grid grid-cols-2 gap-6 border-y border-hair py-7 sm:grid-cols-3">
            <div>
              <dt className="eyebrow">Notebooks</dt>
              <dd className="mt-2 text-[28px] leading-none font-medium tracking-[-0.02em] text-ink tabular-nums">
                {data.subjects.length}
              </dd>
            </div>
            <div>
              <dt className="eyebrow">Resources</dt>
              <dd className="mt-2 text-[28px] leading-none font-medium tracking-[-0.02em] text-ink tabular-nums">
                {data.totalResources}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="eyebrow">Source</dt>
              <dd className="mt-2.5 text-[13px] text-ink/90">
                {usingApi ? "Google Drive API v3" : "Public Drive folder"}
              </dd>
              <dd className="mt-1 text-[11.5px] text-faint">
                Synced {formatDate(data.generatedAt)}
              </dd>
            </div>
          </dl>

          <section className="mt-12">
            <h2 className="text-[19px] font-medium tracking-[-0.01em] text-ink">Live from Google Drive</h2>
            <div className="mt-4 space-y-4 text-[14px] leading-relaxed text-dim">
              <p>
                The site reads the{" "}
                <a
                  href={DRIVE_FOLDER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ink underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-white"
                >
                  SOAI MATERIAL folder
                </a>{" "}
                on every request, walking folders recursively. Folders that hold files become
                notebooks; exam and question-paper folders are matched to their notebook by subject
                code, and everything else is grouped by the type of file it is.
              </p>
              <p>
                Listings are cached for five minutes, then refreshed automatically. Upload a PDF to a
                subject folder in Drive and it appears on the site shortly after — no code change and
                no rebuild. When a server-side{" "}
                <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-ink/90">
                  GOOGLE_DRIVE_API_KEY
                </code>{" "}
                is configured, the official Drive API v3 is used (with pagination). Without a key,
                the site falls back to reading the public folder listing.
              </p>
            </div>
          </section>

          <section className="mt-12">
            <h2 className="text-[19px] font-medium tracking-[-0.01em] text-ink">Under the hood</h2>
            <ul className="mt-4 divide-y divide-white/[0.08] border-y border-hair text-[14px]">
              {[
                ["Experience", "Three.js and React Three Fiber. The star, spine and glass notebooks are procedural 3D geometry — no model files, HDRIs or images."],
                ["Motion", "GSAP ScrollTrigger drives the scroll journey: the chromatic pass, the spine reveal and the spiral convergence of the notebooks."],
                ["Documents", "pdf.js renders PDFs in the browser with a self-hosted worker, page navigation, zoom and full-screen."],
                ["Platform", "Next.js App Router, TypeScript, Tailwind CSS. ISR keeps subject routes fast and fresh; the app deploys on Vercel with no extra services."],
              ].map(([title, body]) => (
                <li key={title} className="grid gap-1 py-4 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-6">
                  <span className="text-[13px] text-ink">{title}</span>
                  <span className="leading-relaxed text-dim">{body}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-12">
            <h2 className="text-[19px] font-medium tracking-[-0.01em] text-ink">Credits</h2>
            <div className="mt-4 space-y-3 text-[13.5px] leading-relaxed text-dim">
              <p>
                Type set in Geist (Vercel, SIL Open Font License) and Instrument Serif (SIL Open
                Font License). The visual direction is inspired by the Axis concept site by Studio
                Putto.
              </p>
              <p>
                Content belongs to its authors. The hub only indexes and displays files that are
                already shared in the SOAI MATERIAL Drive folder.
              </p>
            </div>
          </section>

          {error ? (
            <p className="mt-10 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-[12.5px] leading-relaxed text-dim">
              Google Drive could not be read when this page was built: {error}
            </p>
          ) : null}

          <div className="mt-12 flex flex-wrap items-center gap-6 text-[13px]">
            <Link href="/" className="nav-link" data-active="true">
              Open the library
            </Link>
            <Link href="/search" className="nav-link">
              Search resources
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
