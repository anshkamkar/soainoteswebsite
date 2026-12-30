"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Download, FileText, LoaderCircle, Search, X } from "lucide-react";
import type { SearchResults } from "@/lib/library";
import { KIND_LABELS } from "@/lib/library";
import { pad2 } from "@/lib/format";

export interface SearchSubjectBrief {
  slug: string;
  name: string;
  code: string;
  index: number;
  resourceCount: number;
}

interface SearchPanelProps {
  variant: "overlay" | "page";
  subjects: SearchSubjectBrief[];
  autoFocus?: boolean;
  onClose?: () => void;
  onNavigate?: () => void;
  initialQuery?: string;
}

const SUGGESTIONS = ["Data Structures", "AIF", "Unit 3", "MIDSEM", "PPT"];

export default function SearchPanel({
  variant,
  subjects,
  autoFocus = false,
  onClose,
  onNavigate,
  initialQuery = "",
}: SearchPanelProps) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (autoFocus) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [autoFocus]);

  useEffect(() => {
    if (variant !== "overlay") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [variant, onClose]);

  useEffect(() => {
    if (trimmed.length < 2) {
      setResults(null);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Search failed (HTTP ${response.status})`);
        const payload = (await response.json()) as SearchResults;
        setResults(payload);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError("Search is not available right now. Try again in a moment.");
        setResults(null);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  const showingIdle = trimmed.length < 2;
  const quickSubjects = useMemo(() => subjects.slice(0, 8), [subjects]);

  const handleSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      if (variant === "overlay" && trimmed.length >= 2) {
        onNavigate?.();
      }
    },
    [variant, trimmed, onNavigate],
  );

  return (
    <div className="flex min-h-0 flex-col text-ink">
      <form onSubmit={handleSubmit} className="flex items-center gap-3 border-b border-hair px-5 py-4">
        <Search size={18} className="shrink-0 text-dim" aria-hidden="true" />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Search subjects, units, question papers…"
          aria-label="Search the library"
          autoComplete="off"
          spellCheck={false}
          className="search-input w-full min-w-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint md:text-base [&::-webkit-search-cancel-button]:hidden"
        />
        {loading ? (
          <LoaderCircle size={16} className="shrink-0 animate-spin text-dim" aria-label="Searching" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="icon-btn shrink-0"
          >
            <X size={15} />
          </button>
        ) : variant === "overlay" ? (
          <kbd className="hidden shrink-0 rounded-md border border-hair px-1.5 py-0.5 font-sans text-[10px] text-faint md:inline">
            Esc
          </kbd>
        ) : null}
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3 md:max-h-[60vh]">
        {showingIdle ? (
          <div className="px-3 pt-1 pb-3">
            <p className="eyebrow">Notebooks</p>
            <ul className="mt-3 grid gap-0.5 sm:grid-cols-2">
              {quickSubjects.map((subject) => (
                <li key={subject.slug}>
                  <Link
                    href={`/subjects/${subject.slug}`}
                    onClick={onNavigate}
                    className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.05]"
                  >
                    <span className="w-6 shrink-0 text-[11px] tabular-nums text-faint">
                      {pad2(subject.index)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[14px] text-ink sm:text-[13.5px]">
                      {subject.name}
                    </span>
                    <span className="shrink-0 text-[11px] tracking-[0.12em] text-faint uppercase">
                      {subject.code || `${subject.resourceCount}`}
                    </span>
                  </Link>
                </li>
              ))}
              {quickSubjects.length === 0 && (
                <li className="px-3 py-2 text-[13px] text-dim">No notebooks are available yet.</li>
              )}
            </ul>
            <div className="mt-5 flex flex-wrap items-center gap-2 px-3">
              <span className="text-[11px] text-faint">Try</span>
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setQuery(suggestion);
                    inputRef.current?.focus();
                  }}
                  className="chip h-7 px-2.5 text-[11.5px]"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : error ? (
          <p className="px-4 py-10 text-center text-[13px] text-dim">{error}</p>
        ) : results && results.total === 0 && !loading ? (
          <div className="px-4 py-12 text-center">
            <p className="text-[15px] text-ink">No matches for “{trimmed}”.</p>
            <p className="mt-2 text-[13px] text-dim">
              Search a subject name, a code like DS, a unit like Unit 3, or a file name.
            </p>
          </div>
        ) : results ? (
          <div className="pb-2">
            {results.subjects.length > 0 && (
              <section aria-label="Notebooks">
                <p className="eyebrow px-3 pt-2 pb-2">Notebooks</p>
                <ul>
                  {results.subjects.map((subject) => (
                    <li key={subject.slug}>
                      <Link
                        href={`/subjects/${subject.slug}`}
                        onClick={onNavigate}
                        className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.05]"
                      >
                        <span className="w-6 shrink-0 text-[11px] tabular-nums text-faint">
                          {pad2(subject.index)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                          {subject.name}
                        </span>
                        <span className="shrink-0 text-[11px] tracking-[0.12em] text-faint uppercase">
                          {subject.code}
                        </span>
                        <span className="shrink-0 text-[11px] whitespace-nowrap text-faint">
                          {subject.resourceCount} files
                        </span>
                        <ArrowUpRight
                          size={14}
                          className="shrink-0 text-faint transition-colors group-hover:text-ink"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {results.resources.length > 0 && (
              <section aria-label="Resources" className="mt-3">
                <p className="eyebrow flex items-baseline justify-between px-3 pt-2 pb-2">
                  <span>Resources</span>
                  <span className="tracking-[0.08em] normal-case">
                    {results.total} {results.total === 1 ? "match" : "matches"}
                  </span>
                </p>
                <ul>
                  {results.resources.map((resource) => {
                    const href = resource.subject
                      ? `/subjects/${resource.subject.slug}?file=${resource.id}`
                      : resource.openUrl;
                    const external = !resource.subject;
                    return (
                      <li key={resource.id} className="group relative">
                        <Link
                          href={href}
                          onClick={onNavigate}
                          target={external ? "_blank" : undefined}
                          rel={external ? "noopener noreferrer" : undefined}
                          className="flex items-center gap-3 rounded-xl px-3 py-2.5 pr-12 transition-colors hover:bg-white/[0.05]"
                        >
                          <FileText size={15} className="shrink-0 text-dim" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14px] text-ink">{resource.title}</span>
                            <span className="mt-0.5 block truncate text-[11.5px] text-faint">
                              {resource.subject
                                ? `${resource.subject.name}${resource.subject.code ? ` (${resource.subject.code})` : ""}`
                                : resource.folderPath.slice(-2).join(" / ")}
                              {" · "}
                              {KIND_LABELS[resource.kind]}
                              {resource.unit ? ` · ${resource.unit}` : ""}
                            </span>
                          </span>
                        </Link>
                        <a
                          href={resource.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Download ${resource.name}`}
                          title="Download"
                          className="icon-btn absolute top-1/2 right-2 -translate-y-1/2 opacity-60 group-hover:opacity-100"
                        >
                          <Download size={14} />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {loading && results.total === 0 && (
              <p className="px-4 py-8 text-center text-[13px] text-dim">Searching…</p>
            )}
          </div>
        ) : (
          <p className="px-4 py-10 text-center text-[13px] text-dim">Searching…</p>
        )}
      </div>
    </div>
  );
}
