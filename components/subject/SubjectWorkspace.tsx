"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Download,
  ExternalLink,
  File as FileIcon,
  FileImage,
  FileText,
  Search,
  X,
} from "lucide-react";
import {
  KIND_LABELS,
  kindsForSubject,
  type Resource,
  type ResourceKind,
  type Subject,
} from "@/lib/library";
import { formatBytes, formatDate, pad2 } from "@/lib/format";

const DocumentViewer = dynamic(() => import("./DocumentViewer"), { ssr: false });

interface SubjectWorkspaceProps {
  subject: Subject;
  totalSubjects: number;
}

type FilterKind = "all" | ResourceKind;

function matchesQuery(resource: Resource, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack = [
    resource.title,
    resource.name,
    resource.unit ?? "",
    KIND_LABELS[resource.kind],
    resource.folderPath.join(" "),
    resource.extension,
  ]
    .join(" ")
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function fileTypeLabel(resource: Resource): string {
  if (resource.isPdf) return "PDF";
  if (resource.isImage) return "Image";
  if (resource.extension) return resource.extension.toUpperCase();
  return "File";
}

function ResourceRow({
  resource,
  onOpen,
}: {
  resource: Resource;
  onOpen: (resource: Resource) => void;
}) {
  const Icon = resource.isPdf ? FileText : resource.isImage ? FileImage : FileIcon;
  const previewable = resource.isPdf || resource.isImage;
  const folderLabel =
    resource.kind === "question-papers" && resource.folderPath.length > 0
      ? resource.folderPath[resource.folderPath.length - 1]
      : null;

  return (
    <li className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-hair py-4 md:gap-x-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-hair bg-white/[0.03] text-dim transition-colors duration-300 group-hover:text-ink">
        <Icon size={17} aria-hidden="true" />
      </span>

      <div className="min-w-0">
        <button
          type="button"
          onClick={() => onOpen(resource)}
          title={previewable ? `Preview ${resource.name}` : `Open ${resource.name} in Google Drive`}
          className="block max-w-full cursor-pointer truncate text-left text-[14.5px] font-medium text-ink transition-colors duration-300 hover:text-white md:text-[15px]"
        >
          {resource.title}
        </button>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-faint">
          {resource.unit ? <span className="text-dim">{resource.unit}</span> : null}
          <span>{fileTypeLabel(resource)}</span>
          {resource.size ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(resource.size)}</span>
            </>
          ) : null}
          {resource.modifiedAt ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{formatDate(resource.modifiedAt)}</span>
            </>
          ) : null}
          {folderLabel ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{folderLabel}</span>
            </>
          ) : null}
        </p>
      </div>

      <div className="flex items-center gap-0.5 md:gap-1">
        <button
          type="button"
          onClick={() => onOpen(resource)}
          className="chip hidden h-8 cursor-pointer px-3.5 text-[11.5px] md:inline-flex"
        >
          {previewable ? "Preview" : "Open"}
        </button>
        <a
          href={resource.downloadUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-btn"
          aria-label={`Download ${resource.name}`}
          title="Download"
        >
          <Download size={15} />
        </a>
        <a
          href={resource.openUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-btn"
          aria-label={`Open ${resource.name} in Google Drive`}
          title="Open in Google Drive"
        >
          <ExternalLink size={14} />
        </a>
      </div>
    </li>
  );
}

/**
 * Subject workspace: every resource in one notebook, grouped by the categories
 * discovered from the Drive folder, with in-subject search, preview, download
 * and Drive links.
 */
export default function SubjectWorkspace({ subject, totalSubjects }: SubjectWorkspaceProps) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<FilterKind>("all");
  const [active, setActive] = useState<Resource | null>(null);

  const kinds = useMemo(() => kindsForSubject(subject), [subject]);

  /* ------------------------- deep link (?file=id) ------------------------ */

  const syncFileParam = useCallback((id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("file", id);
    else url.searchParams.delete("file");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("file");
    if (!requested) return;
    const match = subject.resources.find((resource) => resource.id === requested);
    if (match) setActive(match);
  }, [subject]);

  const openResource = useCallback(
    (resource: Resource) => {
      if (resource.isPdf || resource.isImage) {
        setActive(resource);
        syncFileParam(resource.id);
      } else {
        window.open(resource.openUrl, "_blank", "noopener,noreferrer");
      }
    },
    [syncFileParam],
  );

  const closeViewer = useCallback(() => {
    setActive(null);
    syncFileParam(null);
  }, [syncFileParam]);

  /* ------------------------------ filtering ----------------------------- */

  const tokens = useMemo(
    () =>
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    [query],
  );

  const filtered = useMemo(
    () => subject.resources.filter((resource) => matchesQuery(resource, tokens)),
    [subject.resources, tokens],
  );

  const groups = useMemo(() => {
    if (kind !== "all") {
      const items = filtered.filter((resource) => resource.kind === kind);
      return items.length > 0 ? [{ kind, items }] : [];
    }
    return kinds
      .map((candidate) => ({
        kind: candidate,
        items: filtered.filter((resource) => resource.kind === candidate),
      }))
      .filter((group) => group.items.length > 0);
  }, [filtered, kind, kinds]);

  const filtersActive = query.trim().length > 0 || kind !== "all";
  const clearFilters = () => {
    setQuery("");
    setKind("all");
  };

  const folderCrumb = subject.folderPath.join(" / ");

  return (
    <main className="relative min-h-screen overflow-hidden">
      {/* Restrained ambient light, echoing the chrome palette of the landing page. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] bg-[radial-gradient(58%_58%_at_72%_0%,rgba(124,140,255,0.11),transparent_70%)]"
      />

      <div className="relative mx-auto w-full max-w-6xl px-6 pt-28 pb-12 md:px-8 md:pt-36">
        <Link
          href="/#library"
          className="inline-flex items-center gap-2 text-[12.5px] text-dim transition-colors duration-300 hover:text-ink"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Notebook library
        </Link>

        <header className="mt-8 md:mt-10">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="eyebrow">
              {pad2(subject.index)} / {pad2(Math.max(totalSubjects, subject.index))}
              {subject.code ? ` — ${subject.code}` : " — Notebook"}
            </span>
            {folderCrumb ? (
              <>
                <span className="hidden h-px w-10 bg-hair-strong sm:block" aria-hidden="true" />
                <span className="truncate text-[11.5px] text-faint">{folderCrumb}</span>
              </>
            ) : null}
          </div>

          <div className="mt-5 flex flex-col gap-7 md:flex-row md:items-end md:justify-between md:gap-10">
            <h1 className="max-w-[20ch] text-[clamp(38px,5.6vw,74px)] leading-[0.95] font-semibold tracking-[-0.04em] text-ink">
              {subject.name}
            </h1>

            <dl className="flex shrink-0 items-end gap-9">
              <div>
                <dt className="eyebrow">Resources</dt>
                <dd className="mt-1.5 text-[24px] leading-none font-medium tracking-[-0.02em] text-ink tabular-nums">
                  {subject.resourceCount}
                </dd>
              </div>
              <div>
                <dt className="eyebrow">Updated</dt>
                <dd className="mt-2 text-[13px] whitespace-nowrap text-ink/90">
                  {formatDate(subject.updatedAt) || "—"}
                </dd>
              </div>
            </dl>
          </div>
        </header>

        {/* Category filters + in-subject search */}
        <div className="mt-10 flex flex-col gap-4 border-y border-hair py-5 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Resource categories"
            className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 lg:pb-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={kind === "all"}
              data-active={kind === "all"}
              className="chip cursor-pointer"
              onClick={() => setKind("all")}
            >
              All
              <span className="text-[11px] opacity-60 tabular-nums">{subject.resourceCount}</span>
            </button>
            {kinds.map((candidate) => (
              <button
                key={candidate}
                type="button"
                role="tab"
                aria-selected={kind === candidate}
                data-active={kind === candidate}
                className="chip cursor-pointer"
                onClick={() => setKind(candidate)}
              >
                {KIND_LABELS[candidate]}
                <span className="text-[11px] opacity-60 tabular-nums">{subject.counts[candidate]}</span>
              </button>
            ))}
          </div>

          <label className="relative flex w-full items-center lg:w-80">
            <span className="sr-only">Search in {subject.name}</span>
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 text-faint"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              type="search"
              placeholder="Search in this notebook…"
              autoComplete="off"
              spellCheck={false}
              className="search-input h-10 w-full rounded-full border border-hair bg-white/[0.03] pr-10 pl-9 text-[13px] text-ink outline-none transition-colors placeholder:text-faint focus:border-white/25 [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="icon-btn absolute right-1.5 h-7 w-7 rounded-full"
              >
                <X size={13} />
              </button>
            ) : null}
          </label>
        </div>

        {/* Resource list */}
        {subject.resourceCount === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="text-[15px] text-ink">No resources in this notebook yet.</p>
            <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-dim">
              Add files to this subject folder in Google Drive. They will appear here automatically,
              without a rebuild.
            </p>
          </div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="text-[15px] text-ink">No resources match your filters.</p>
            <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-dim">
              Try a different word, a unit number, or clear the filters.
            </p>
            {filtersActive ? (
              <button type="button" onClick={clearFilters} className="chip mt-5 cursor-pointer">
                Clear filters
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-4">
            {groups.map((group) => (
              <section key={group.kind} aria-label={KIND_LABELS[group.kind]} className="mt-8 first:mt-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="text-[13px] font-medium tracking-[0.02em] text-ink">
                    {KIND_LABELS[group.kind]}
                  </h2>
                  <span className="text-[11.5px] text-faint tabular-nums">
                    {group.items.length} {group.items.length === 1 ? "file" : "files"}
                  </span>
                </div>
                <ul className="mt-3 border-t border-hair">
                  {group.items.map((resource) => (
                    <ResourceRow key={resource.id} resource={resource} onOpen={openResource} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {/* Footer note */}
        <div className="mt-16 flex flex-col gap-3 border-t border-hair pt-6 text-[12px] text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>Files are read live from the SOAI MATERIAL folder on Google Drive.</p>
          <Link
            href="/#library"
            className="inline-flex items-center gap-1.5 text-dim transition-colors hover:text-ink"
          >
            All notebooks
            <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {active ? <DocumentViewer resource={active} onClose={closeViewer} /> : null}
    </main>
  );
}
