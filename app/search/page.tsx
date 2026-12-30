import type { Metadata } from "next";
import Nav from "@/components/Nav";
import SiteFooter from "@/components/SiteFooter";
import SearchPanel, { type SearchSubjectBrief } from "@/components/SearchPanel";
import { getLibrary } from "@/lib/library";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Search",
  description: "Search every SOAI notebook, unit, question paper and file name in the library.",
};

export default async function SearchPage() {
  const { data, error } = await getLibrary();
  const subjects: SearchSubjectBrief[] = data.subjects.map((subject) => ({
    slug: subject.slug,
    name: subject.name,
    code: subject.code,
    index: subject.index,
    resourceCount: subject.resourceCount,
  }));

  return (
    <>
      <Nav />
      <main className="relative min-h-screen overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] bg-[radial-gradient(58%_58%_at_65%_0%,rgba(124,140,255,0.11),transparent_70%)]"
        />
        <div className="relative mx-auto w-full max-w-3xl px-6 pt-32 pb-16 md:px-8 md:pt-40">
          <p className="eyebrow">Search</p>
          <h1 className="mt-5 text-[clamp(36px,5.2vw,66px)] leading-[0.96] font-semibold tracking-[-0.04em] text-ink">
            Find a page <em className="font-normal">in the library.</em>
          </h1>
          <p className="mt-5 max-w-lg text-[14px] leading-relaxed text-dim">
            Search subjects, codes, unit numbers, question papers and file names across every
            notebook. Results open directly in the right notebook, on the right resource.
          </p>

          <div className="glass mt-9 overflow-hidden rounded-2xl">
            <SearchPanel variant="page" autoFocus subjects={subjects} />
          </div>

          {error ? (
            <p className="mt-5 text-[12.5px] leading-relaxed text-dim">
              Google Drive could not be read right now: {error}
            </p>
          ) : (
            <p className="mt-5 text-[12px] text-faint">
              {data.subjects.length} notebooks · {data.totalResources} resources indexed ·{" "}
              {data.source === "google-drive-api" ? "Google Drive API" : "public Drive folder"}
            </p>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
