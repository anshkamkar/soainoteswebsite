"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import gsap from "gsap";

export interface NotebookOpenArgs {
  href: string;
  title: string;
  code?: string;
  index?: number;
  /** Screen rectangle the glass panel should grow from (a 3D card projection). */
  rect?: { top: number; left: number; width: number; height: number } | null;
}

interface TransitionContextValue {
  open: (args: NotebookOpenArgs) => void;
}

const TransitionContext = createContext<TransitionContextValue | null>(null);

export function useNotebookTransition(): TransitionContextValue {
  const ctx = useContext(TransitionContext);
  if (!ctx) throw new Error("useNotebookTransition must be used inside NotebookTransitionProvider");
  return ctx;
}

/**
 * Shared-element style page transition: a glass panel grows out of the clicked
 * notebook into a full-screen surface, the route changes underneath, and the
 * overlay fades away to reveal the subject workspace.
 */
export function NotebookTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const [active, setActive] = useState<NotebookOpenArgs | null>(null);
  const activeRef = useRef<NotebookOpenArgs | null>(null);
  const pushedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const overlayRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const push = useCallback(
    (href: string) => {
      if (pushedRef.current) return;
      pushedRef.current = true;
      router.push(href);
    },
    [router],
  );

  const open = useCallback(
    (args: NotebookOpenArgs) => {
      if (activeRef.current) return;
      activeRef.current = args;
      pushedRef.current = false;
      setActive(args);
      router.prefetch(args.href);
    },
    [router],
  );

  const value = useMemo(() => ({ open }), [open]);

  // Enter animation, runs after the overlay has rendered for the first time.
  useEffect(() => {
    if (!active) return;
    const overlay = overlayRef.current;
    const backdrop = backdropRef.current;
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!overlay || !backdrop || !panel || !content) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rect = active.rect;
    const from = rect
      ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
      : { top: vh * 0.22, left: vw * 0.18, width: vw * 0.64, height: vh * 0.5 };

    gsap.set(overlay, { autoAlpha: 1, pointerEvents: "auto" });
    gsap.set(backdrop, { opacity: reduce ? 1 : 0 });
    gsap.set(panel, { ...from, borderRadius: rect ? 24 : 28 });
    gsap.set(content, { autoAlpha: reduce ? 1 : 0, y: reduce ? 0 : 26 });

    if (reduce) {
      gsap.set(panel, { top: 0, left: 0, width: vw, height: vh, borderRadius: 0 });
      push(active.href);
      return;
    }

    const tl = gsap.timeline();
    tl.to(backdrop, { opacity: 1, duration: 0.5, ease: "power2.out" }, 0)
      .to(
        panel,
        { top: 0, left: 0, width: vw, height: vh, borderRadius: 0, duration: 0.85, ease: "power3.inOut" },
        0,
      )
      .to(content, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power2.out" }, 0.32)
      .add(() => push(active.href), 0.52);

    timerRef.current = window.setTimeout(() => push(active.href), 1700);

    return () => {
      tl.kill();
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [active, push]);

  // Exit animation: the new route has rendered underneath the overlay.
  useEffect(() => {
    if (!activeRef.current || !pushedRef.current) return;
    const overlay = overlayRef.current;
    const content = contentRef.current;
    if (!overlay) {
      activeRef.current = null;
      pushedRef.current = false;
      setActive(null);
      return;
    }

    const target = activeRef.current;
    const finish = () => {
      activeRef.current = null;
      pushedRef.current = false;
      setActive(null);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.to(overlay, { autoAlpha: 0, duration: 0.15, onComplete: finish });
      return;
    }

    const tl = gsap.timeline();
    if (content) tl.to(content, { autoAlpha: 0, y: -18, duration: 0.32, ease: "power2.in" }, 0);
    tl.to(overlay, { autoAlpha: 0, duration: 0.55, ease: "power2.inOut", onComplete: finish }, 0.2);

    // Safety net if the navigation was to the same route.
    timerRef.current = window.setTimeout(() => {
      if (activeRef.current === target) finish();
    }, 3000);

    return () => {
      tl.kill();
    };
    // Only re-run when the route actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Lock scroll while the overlay is on screen.
  useEffect(() => {
    if (!active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);

  return (
    <TransitionContext.Provider value={value}>
      {children}

      {active && (
        <div
          ref={overlayRef}
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[90]"
          style={{ visibility: "hidden", opacity: 0 }}
        >
          <div ref={backdropRef} className="absolute inset-0 bg-black/85 backdrop-blur-xl" />

          <div
            ref={panelRef}
            className="absolute overflow-hidden border border-white/10 bg-[#05060a] shadow-[0_60px_160px_rgba(0,0,0,0.8)]"
            style={{ willChange: "top, left, width, height" }}
          >
            {/* smoked-glass sheen */}
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(140deg,rgba(40,44,62,0.55)_0%,rgba(6,7,11,0.2)_38%,rgba(6,7,11,0.75)_100%)]" />
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(110%_80%_at_50%_-10%,rgba(126,140,255,0.22),transparent_58%)]" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
            <div className="pointer-events-none absolute inset-0 paper-grain opacity-40" />

            <div
              ref={contentRef}
              className="relative flex h-full w-full flex-col items-center justify-center px-6 text-center"
            >
              <span className="eyebrow">
                {active.index ? `${String(active.index).padStart(2, "0")} — Notebook` : "Notebook"}
              </span>
              <h2 className="mt-5 max-w-[16ch] text-[clamp(34px,6vw,88px)] leading-[0.95] font-semibold tracking-[-0.04em] text-ink">
                {active.title}
              </h2>
              {active.code ? (
                <p className="mt-5 text-[12px] tracking-[0.32em] text-dim uppercase">{active.code}</p>
              ) : null}
              <span className="mt-8 inline-flex items-center gap-2 text-[12px] text-faint">
                <span className="h-1 w-1 animate-pulse rounded-full bg-ink" />
                Opening notebook
              </span>
            </div>
          </div>
        </div>
      )}
    </TransitionContext.Provider>
  );
}
