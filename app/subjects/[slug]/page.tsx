import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Nav from "@/components/Nav";
import SiteFooter from "@/components/SiteFooter";
import SubjectWorkspace from "@/components/subject/SubjectWorkspace";
import { getLibrary } from "@/lib/library";

// Subjects are discovered from Google Drive at request time and cached; new
// uploads and new subject folders are picked up without a rebuild.
export const revalidate = 300;
export const dynamicParams = true;

interface SubjectPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: SubjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { data } = await getLibrary();
  const subject = data.subjects.find((item) => item.slug === slug);

  if (!subject) return { title: "Notebook not found" };

  const title = `${subject.name}${subject.code ? ` (${subject.code})` : ""}`;
  return {
    title,
    description: `${subject.resourceCount} notes, slides and question papers for ${subject.name}, read live from the SOAI Google Drive library.`,
  };
}

export default async function SubjectPage({ params }: SubjectPageProps) {
  const { slug } = await params;
  const { data, error } = await getLibrary();
  const subject = data.subjects.find((item) => item.slug === slug);

  if (!subject) {
    if (error) {
      return (
        <>
          <Nav />
          <main className="relative flex min-h-screen items-center justify-center px-6 pt-28 pb-20">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_30%,rgba(120,130,220,0.10),transparent_70%)]" />
            <div className="relative max-w-lg text-center">
              <p className="eyebrow">Google Drive unavailable</p>
              <h1 className="mt-5 text-[clamp(30px,4.6vw,52px)] leading-[0.98] font-semibold tracking-[-0.04em]">
                This notebook could not be <em className="font-normal">loaded.</em>
              </h1>
              <p className="mt-5 text-[13.5px] leading-relaxed break-words text-dim">{error}</p>
              <Link href="/" className="chip mt-8">
                Back to home
              </Link>
            </div>
          </main>
          <SiteFooter />
        </>
      );
    }
    notFound();
  }

  return (
    <>
      <Nav />
      <SubjectWorkspace subject={subject} totalSubjects={data.subjects.length} />
      <SiteFooter />
    </>
  );
}
