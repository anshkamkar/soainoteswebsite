"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowUpRight, Search, X } from "lucide-react";
import type { LibraryData, Subject } from "@/lib/library";
import { JOURNEY, SCROLL_HEIGHT_VH } from "@/lib/journey";
import { pad2 } from "@/lib/format";
import Nav from "@/components/Nav";
import SearchPanel, { type SearchSubjectBrief } from "@/components/SearchPanel";
import { useNotebookTransition } from "@/components/NotebookTransition";

const HomeExperience = dynamic(() => import("@/components/experience/HomeExperience"), {
  ssr: false,
  loading: () => null,
});

interface HomeClientProps {
  library: LibraryData;
  error: string | null;
}

/**
 * Home page shell: a tall scroll spacer drives the fixed 3D canvas and the
 * fixed DOM overlays (hero copy, chromatic wipe, library copy) with GSAP
 * ScrollTrigger.
 */
export default function HomeClient({ library, error }: HomeClientProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const wipeRef = useRef<HTMLDivElement>(null);
  const libraryRef = useRef<HTMLElement>(null);
  const progressRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });

  const { open } = useNotebookTransition();

  const [searchOpen, setSearchOpen] = useState(false);
  const [webglOk, setWebglOk] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [quality, setQuality] = useState<"high" | "low">("high");

  const subjects = library.subjects;

  const subjectsBrief = useMemo<SearchSubjectBrief[]>(
    () =>
      subjects.map((subject) => ({
        slug: subject.slug,
        name: subject.name,
        code: subject.code,
        index: subject.index,
        resourceCount: subject.resourceCount,
      })),
    [subjects],
  );

  /* ---------------------------- environment ---------------------------- */

  useEffect(() => {
    try {
      const probe = document.createElement("canvas");
      const gl = probe.getContext("webgl2") || probe.getContext("webgl");
      setWebglOk(Boolean(gl));
    } catch {
      setWebglOk(false);
    }

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(motionQuery.matches);
    const onMotionChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    motionQuery.addEventListener("change", onMotionChange);

    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const cores = navigator.hardwareConcurrency ?? 8;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    setQuality(coarse || window.innerWidth < 820 || cores <= 4 || memory <= 4 ? "low" : "high");

    return () => motionQuery.removeEventListener("change", onMotionChange);
  }, []);

  /* ------------------------- cursor tracking --------------------------- */

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      pointerRef.current = {
        x: (event.clientX / window.innerWidth) * 2 - 1,
        y: (event.clientY / window.innerHeight) * 2 - 1,
      };
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  /* --------------------- scroll-driven DOM layers ---------------------- */

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    const spacer = spacerRef.current;
    const hero = heroRef.current;
    const wipe = wipeRef.current;
    const libraryLayer = libraryRef.current;
    if (!spacer || !hero || !wipe || !libraryLayer) return;

    const ctx = gsap.context(() => {
      // Raw page progress for the 3D scene.
      ScrollTrigger.create({
        trigger: spacer,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => {
          progressRef.current = self.progress;
        },
        onRefresh: (self) => {
          progressRef.current = self.progress;
        },
      });

      // Overlay choreography. The empty tween at position 1 fixes the total
      // duration to 1 so timeline positions equal page progress values.
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: spacer, start: "top top", end: "bottom bottom", scrub: true },
      });
      tl.to(hero, { autoAlpha: 0, y: -64, duration: 0.08 }, JOURNEY.heroHold + 0.005)
        .fromTo(
          wipe,
          { autoAlpha: 0 },
          { autoAlpha: 0.92, duration: 0.055, ease: "power1.in" },
          JOURNEY.chromaPeak - 0.005,
        )
        .to(wipe, { autoAlpha: 0, duration: 0.062, ease: "power2.out" }, JOURNEY.chromaEnd - 0.07)
        .fromTo(
          libraryLayer,
          { autoAlpha: 0, y: 40 },
          { autoAlpha: 1, y: 0, duration: 0.085, ease: "power2.out" },
          JOURNEY.libraryStart + 0.02,
        )
        .to({}, { duration: 0.001 }, 1);
    }, rootRef);

    // Deep link /#library jumps to the final, interactive library state.
    const jumpToHash = () => {
      if (window.location.hash !== "#library") return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo({ top: Math.round(max * 0.96), behavior: "auto" });
    };
    const raf = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
      jumpToHash();
    });

    return () => {
      cancelAnimationFrame(raf);
      ctx.revert();
    };
  }, []);

  /* ------------------------------ search ------------------------------- */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setSearchOpen((current) => !current);
      } else if (event.key === "/" && !typing && !searchOpen) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [searchOpen]);

  /* ----------------------------- actions ------------------------------- */

  const goToLibrary = useCallback(() => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.round(max * 0.96), behavior: reducedMotion ? "auto" : "smooth" });
  }, [reducedMotion]);

  const openFromList = useCallback(
    (subject: Subject, element: HTMLElement) => {
      const bounds = element.getBoundingClientRect();
      open({
        href: `/subjects/${subject.slug}`,
        title: subject.name,
        code: subject.code,
        index: subject.index,
        rect: { top: bounds.top, left: bounds.left, width: bounds.width, height: bounds.height },
      });
    },
    [open],
  );

  const closeSearch = useCallback(() => setSearchOpen(false), []);

  return (
    <div ref={rootRef} className="relative bg-black text-ink">
      {/* Scroll driver: the whole journey lives in this page height. */}
      <div ref={spacerRef} aria-hidden="true" style={{ height: `${SCROLL_HEIGHT_VH}vh` }} />

      {/* 3D layer */}
      {webglOk ? (
        <div className="fixed inset-0 z-0">
          <HomeExperience
            subjects={subjects}
            progressRef={progressRef}
            pointerRef={pointerRef}
            reducedMotion={reducedMotion}
            quality={quality}
          />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(55%_45%_at_68%_42%,rgba(190,200,230,0.2),transparent_70%)]"
        />
      )}

      {/* Chromatic wipe: a full-bleed liquid sheen that carries the star into the library. */}
      <div
        ref={wipeRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[5]"
        style={{ visibility: "hidden", opacity: 0 }}
      >
        <div className="absolute inset-0 bg-black" />
        {/* Diagonal liquid-chrome bands: light, dark and spectral zones keep it metallic */}
        <div className="absolute -inset-[20%] -rotate-[10deg] bg-[linear-gradient(112deg,#0b0618_0%,#3b2bd6_6%,#cfe0ff_11%,#ff6fd0_17%,#120c26_23%,#ffe9a8_29%,#7dffe4_35%,#1b1f6b_42%,#f3f6ff_48%,#2a1a5e_54%,#ff9fbf_60%,#8f6bff_66%,#0e2a66_72%,#9fe8ff_78%,#120c26_85%,#b9a4ff_91%,#0b0618_100%)] opacity-95 blur-[18px]" />
        {/* Sharp gloss streaks, like mirror highlights sliding across brushed metal */}
        <div className="absolute -inset-[20%] -rotate-[10deg] bg-[repeating-linear-gradient(112deg,rgba(255,255,255,0)_0%,rgba(255,255,255,0.9)_1.1%,rgba(255,255,255,0)_2.6%,rgba(255,255,255,0)_6%,rgba(255,255,255,0.5)_7%,rgba(255,255,255,0)_8.2%,rgba(0,0,0,0.65)_12.5%,rgba(0,0,0,0)_17%)] opacity-70 blur-[3px]" />
        {/* Corner falloff keeps the sheen from looking like flat fog */}
        <div className="absolute inset-0 bg-[radial-gradient(70%_70%_at_54%_44%,rgba(0,0,0,0)_0%,rgba(0,0,0,0.2)_60%,rgba(0,0,0,0.7)_100%)]" />
      </div>

      <Nav onSearch={() => setSearchOpen(true)} onNotebooks={goToLibrary} />

      {/* ------------------------------ Hero ------------------------------ */}
      <section
        ref={heroRef}
        aria-label="Introduction"
        className="pointer-events-none fixed inset-0 z-10 flex items-end md:items-center"
      >
        <div className="w-full px-6 pb-[8.5vh] md:px-[6vw] md:pb-0">
          <div className="max-w-[780px]">
            <p className="eyebrow flex items-center gap-2.5">
              <span className="h-1 w-1 rounded-full bg-ink/80" />
              SOAI · Semester 1 · Notes Hub
            </p>
            <h1 className="mt-5 text-[clamp(38px,10vw,64px)] leading-[0.94] font-semibold tracking-[-0.045em] text-ink md:mt-7 md:text-[clamp(46px,4.8vw,100px)] md:leading-[0.93]">
              <span className="md:block">Everything you need</span>{" "}
              <span className="md:block">
                in <em className="font-normal tracking-[-0.015em]">one place.</em>
              </span>
            </h1>
            <p className="mt-6 max-w-[44ch] text-[14px] leading-relaxed text-dim md:mt-8 md:text-[15.5px]">
              Lecture notes, slides and question papers for your semester — pulled live from the
              SOAI Drive library.
            </p>
            <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-x-7 gap-y-4 md:mt-9">
              <button
                type="button"
                onClick={goToLibrary}
                className="group inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-ink"
              >
                <span className="border-b border-white/40 pb-0.5 transition-colors duration-300 group-hover:border-white">
                  Browse notebooks
                </span>
                <ArrowUpRight
                  size={15}
                  className="transition-transform duration-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 text-[14px] text-dim transition-colors duration-300 hover:text-ink"
              >
                <Search size={14} />
                Search the library
              </button>
            </div>
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 hidden items-end justify-between px-6 pb-6 md:flex md:px-8 md:pb-7">
          <p className="text-[12px] text-faint">
            {error
              ? "Live from Google Drive"
              : `${subjects.length} notebooks · ${library.totalResources} resources · live from Google Drive`}
          </p>
          <div className="flex items-center gap-3 text-[10.5px] tracking-[0.24em] text-dim uppercase">
            Scroll
            <span className="cue-line" />
          </div>
        </div>
      </section>

      {/* ----------------------------- Library ---------------------------- */}
      <section
        ref={libraryRef}
        aria-label="Notebook library"
        className="pointer-events-none fixed inset-0 z-10"
        style={{ visibility: "hidden", opacity: 0 }}
      >
        <div className="absolute top-[76px] left-6 max-w-[34vw] md:top-[21vh] md:left-[6vw]">
          {/* Compact heading on small screens so the glass cards stay clear. */}
          <div className="md:hidden">
            <p className="eyebrow">The collection</p>
            <p className="mt-1.5 text-[19px] font-medium tracking-[-0.02em]">
              Pick a <em className="font-normal">notebook.</em>
            </p>
          </div>

          <div className="hidden md:block">
            <p className="eyebrow">02 — The collection</p>
            <h2 className="mt-5 text-[clamp(40px,4.2vw,72px)] leading-[0.96] font-semibold tracking-[-0.04em]">
              Your semester,
              <br />
              <em className="font-normal">in glass.</em>
            </h2>
            <p className="mt-6 max-w-[36ch] text-[14.5px] leading-relaxed text-dim">
              Every notebook, slide deck and question paper, discovered from the Drive folder as it
              changes. Pick a glass panel to open its workspace.
            </p>
            <p className="mt-3 text-[12px] text-faint">
              {subjects.length} {subjects.length === 1 ? "notebook" : "notebooks"} ·{" "}
              {library.totalResources} {library.totalResources === 1 ? "resource" : "resources"}
              {library.source === "google-drive-api" ? " · Drive API" : ""}
            </p>
          </div>

          {error ? (
            <div className="pointer-events-auto mt-6 max-w-[38ch] rounded-xl border border-white/10 bg-white/[0.03] p-4 text-[12.5px] leading-relaxed text-dim">
              <p className="text-ink">Google Drive could not be read.</p>
              <p className="mt-1 break-words">{error}</p>
            </div>
          ) : subjects.length === 0 ? (
            <p className="mt-6 hidden max-w-[34ch] text-[13px] text-dim md:block">
              No notebooks were found in the Drive folder yet. Add a subject folder with PDFs and
              it will appear here automatically.
            </p>
          ) : (
            <ul className="pointer-events-auto mt-9 hidden w-[min(34vw,340px)] md:block">
              {subjects.map((subject) => (
                <li key={subject.slug}>
                  <button
                    type="button"
                    onClick={(event) => openFromList(subject, event.currentTarget)}
                    className="group flex w-full cursor-pointer items-center gap-3 border-b border-hair py-2.5 text-left text-[13px] text-dim transition-colors duration-300 hover:text-ink"
                  >
                    <span className="w-6 shrink-0 text-[11px] tabular-nums text-faint">
                      {pad2(subject.index)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{subject.name}</span>
                    <span className="shrink-0 text-[11px] tracking-[0.1em] text-faint uppercase">
                      {subject.code}
                    </span>
                    <ArrowUpRight
                      size={13}
                      className="shrink-0 text-faint transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Screen-reader route list on small screens (cards are the visual target). */}
          <ul className="sr-only md:hidden">
            {subjects.map((subject) => (
              <li key={subject.slug}>
                <a href={`/subjects/${subject.slug}`}>{subject.name}</a>
              </li>
            ))}
          </ul>
        </div>

        <div className="absolute right-6 bottom-6 hidden items-center gap-3 text-[10.5px] tracking-[0.22em] text-faint uppercase md:right-8 md:bottom-7 md:flex">
          <span className="h-1 w-1 rounded-full bg-ink/70" />
          Select a notebook
        </div>
      </section>

      {/* --------------------------- Search overlay ----------------------- */}
      {searchOpen ? (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Search the library">
          <button
            type="button"
            aria-label="Close search"
            onClick={closeSearch}
            className="absolute inset-0 h-full w-full cursor-default bg-black/75 backdrop-blur-md"
          />
          <div className="relative mx-auto mt-[9vh] w-[min(92vw,680px)]">
            <div className="glass overflow-hidden rounded-2xl">
              <SearchPanel
                variant="overlay"
                autoFocus
                subjects={subjectsBrief}
                onClose={closeSearch}
                onNavigate={closeSearch}
              />
            </div>
            <button
              type="button"
              onClick={closeSearch}
              className="icon-btn glass-soft absolute -top-12 right-0 rounded-full"
              aria-label="Close search"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
