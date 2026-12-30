/**
 * Turns the raw Google Drive tree into the subject / resource model used by the
 * UI. Nothing here is hardcoded per subject: every subject, resource, category
 * and count comes from the discovered folders and files.
 */

import { getDriveTree, type DriveNode, type DriveSource } from "./drive";

export type ResourceKind =
  | "notes"
  | "slides"
  | "question-papers"
  | "assignments"
  | "important-questions"
  | "other";

export const KIND_LABELS: Record<ResourceKind, string> = {
  notes: "Notes",
  slides: "Slides & PPTs",
  "question-papers": "Question Papers",
  assignments: "Assignments",
  "important-questions": "Important Questions",
  other: "Other files",
};

export const KIND_ORDER: ResourceKind[] = [
  "notes",
  "slides",
  "question-papers",
  "assignments",
  "important-questions",
  "other",
];

export interface Resource {
  id: string;
  name: string;
  title: string;
  mimeType: string;
  extension: string;
  kind: ResourceKind;
  /** Human label such as "Unit 4.1", when the file name has one. */
  unit: string | null;
  /** Folder names from the Drive root (exclusive) down to the file's parent. */
  folderPath: string[];
  modifiedAt: string | null;
  size: number | null;
  isPdf: boolean;
  isImage: boolean;
  /** Google Drive "open in new tab" URL. */
  openUrl: string;
  /** Google Drive embeddable preview URL. */
  previewUrl: string;
  /** Direct download URL (CORS enabled, large-file safe). */
  downloadUrl: string;
  subjectSlug?: string;
}

export interface Subject {
  slug: string;
  name: string;
  code: string;
  /** 1-based position in the library, used for the "01 —" card index. */
  index: number;
  folderPath: string[];
  resources: Resource[];
  resourceCount: number;
  counts: Record<ResourceKind, number>;
  updatedAt: string | null;
}

export interface LibraryData {
  rootName: string;
  source: DriveSource;
  subjects: Subject[];
  unfiled: Resource[];
  totalResources: number;
  generatedAt: string;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const FOLDER_MIME = "application/vnd.google-apps.folder";
const PAPER_RX = /\b(qps?|pyqs?|question\s*papers?|question\s*bank|exams?|mid[\s-]?sem\w*|end[\s-]?sem\w*|previous\s*year)\b/i;
/** Folder names like "Data Structures (DS)" carry their short code in brackets. */
const CODE_RX = /\s+\(([A-Za-z][A-Za-z0-9&.-]{1,7})\)\s*$/;

export function driveFileUrl(id: string): { openUrl: string; previewUrl: string; downloadUrl: string } {
  return {
    openUrl: `https://drive.google.com/file/d/${id}/view`,
    previewUrl: `https://drive.google.com/file/d/${id}/preview`,
    downloadUrl: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,
  };
}

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseSubjectFolder(folderName: string): { name: string; code: string } {
  const match = folderName.match(CODE_RX);
  if (match) {
    return { name: folderName.replace(CODE_RX, "").trim(), code: match[1].toUpperCase() };
  }
  return { name: folderName.trim(), code: "" };
}

function stripExtension(name: string): string {
  return name.replace(/\.[A-Za-z0-9]{1,8}$/, "");
}

function fileExtension(name: string): string {
  const match = name.match(/\.([A-Za-z0-9]{1,8})$/);
  return match ? match[1].toLowerCase() : "";
}

function detectUnit(name: string): string | null {
  const match = name.match(/\bunit[\s._-]*([0-9]+(?:\.[0-9]+)?)/i);
  return match ? `Unit ${match[1]}` : null;
}

function classify(fileName: string, folderPath: string[], isPaperBranch: boolean): ResourceKind {
  const haystack = `${folderPath.join(" ")} ${fileName}`;
  if (isPaperBranch) return "question-papers";
  if (/\bassign(ment)?s?\b/i.test(haystack)) return "assignments";
  if (/\bimportant\b|\bimp[ ._-]?questions?\b|\bquestion\s*bank\b/i.test(haystack)) return "important-questions";
  if (/\b(ppt|pptx|slides?|presentation)\b/i.test(fileName) || /\.(ppt|pptx)$/i.test(fileName)) return "slides";
  if (/\.pdf$/i.test(fileName) || /\b(notes?|unit|chapter|module|lecture|lec)\b/i.test(haystack)) return "notes";
  return "other";
}

function isPaperBranch(pathNames: string[]): boolean {
  return pathNames.some((part) => PAPER_RX.test(part));
}

function toResource(file: DriveNode, kind: ResourceKind): Resource {
  const extension = fileExtension(file.name);
  const mime = file.mimeType.toLowerCase();
  const urls = driveFileUrl(file.id);
  return {
    id: file.id,
    name: file.name,
    title: stripExtension(file.name).replace(/\s+/g, " ").trim() || file.name,
    mimeType: file.mimeType,
    extension,
    kind,
    unit: detectUnit(file.name),
    folderPath: file.path,
    modifiedAt: file.modifiedAt,
    size: file.size,
    isPdf: mime === "application/pdf" || extension === "pdf",
    isImage: mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(extension),
    ...urls,
  };
}

function emptyCounts(): Record<ResourceKind, number> {
  return { notes: 0, slides: 0, "question-papers": 0, assignments: 0, "important-questions": 0, other: 0 };
}

function latest(dateA: string | null, dateB: string | null): string | null {
  if (!dateA) return dateB;
  if (!dateB) return dateA;
  return Date.parse(dateA) >= Date.parse(dateB) ? dateA : dateB;
}

/* -------------------------------------------------------------------------- */
/* Library builder                                                            */
/* -------------------------------------------------------------------------- */

interface ContentFolder {
  node: DriveNode;
  files: DriveNode[];
  paper: boolean;
  /** Nearest ancestor (or self) whose name carries a subject code, e.g. "Physics (PC)". */
  codeAncestor: string | null;
}

function collectContentFolders(root: DriveNode): ContentFolder[] {
  const result: ContentFolder[] = [];
  const seen = new Set<string>();

  const visit = (folder: DriveNode, ancestors: string[]) => {
    if (seen.has(folder.id)) return;
    seen.add(folder.id);

    const files = folder.children.filter((child) => !child.isFolder);
    const branch = [...ancestors, folder.name];
    const paper = isPaperBranch(branch);

    if (files.length > 0) {
      let codeAncestor: string | null = null;
      if (!paper) {
        for (let i = ancestors.length - 1; i >= 0; i -= 1) {
          if (CODE_RX.test(ancestors[i])) {
            codeAncestor = ancestors[i];
            break;
          }
        }
      }
      result.push({ node: folder, files, paper, codeAncestor });
    }

    for (const child of folder.children) {
      if (child.isFolder) visit(child, branch);
    }
  };

  visit(root, []);
  return result;
}

function normalizeToken(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,8}$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchesSubject(subject: Subject, file: DriveNode): boolean {
  const token = normalizeToken(file.name);
  const compact = token.replace(/\s+/g, "");
  const targets = new Set<string>();
  if (subject.code) {
    targets.add(normalizeToken(subject.code));
    targets.add(normalizeToken(subject.code).replace(/\s+/g, ""));
  }
  targets.add(normalizeToken(subject.name).replace(/\s+/g, ""));
  if (compact && targets.has(compact)) return true;
  if (subject.code) {
    const code = normalizeToken(subject.code);
    if (code && token.split(" ").includes(code)) return true;
  }
  const nameCompact = normalizeToken(subject.name).replace(/\s+/g, "");
  return nameCompact.length > 3 && compact === nameCompact;
}

/** Builds subjects and resources from a Drive tree. Exported for tests and scripts. */
export function buildLibrary(root: DriveNode): LibraryData {
  const contentFolders = collectContentFolders(root);

  interface Draft {
    folderName: string;
    folderPath: string[];
    resources: Resource[];
  }
  const drafts = new Map<string, Draft>();

  for (const folder of contentFolders) {
    if (folder.paper) continue;
    const subjectFolderName = folder.codeAncestor ?? folder.node.name;
    const folderPath = folder.codeAncestor
      ? folder.node.path.slice(0, folder.node.path.lastIndexOf(folder.codeAncestor) + 1)
      : [...folder.node.path, folder.node.name];

    const key = subjectFolderName.toLowerCase();
    const draft = drafts.get(key) ?? { folderName: subjectFolderName, folderPath, resources: [] };
    for (const file of folder.files) {
      draft.resources.push(toResource(file, classify(file.name, file.path, false)));
    }
    drafts.set(key, draft);
  }

  const subjects: Subject[] = [];
  const usedSlugs = new Set<string>();

  for (const draft of drafts.values()) {
    if (draft.resources.length === 0) continue;
    const { name, code } = parseSubjectFolder(draft.folderName);
    let base = slugify(name) || slugify(draft.folderName) || "subject";
    let slug = code ? `${base}-${slugify(code)}` : base;
    if (usedSlugs.has(slug)) {
      base = slugify(draft.folderName) || base;
      slug = usedSlugs.has(base) ? `${base}-${subjects.length + 1}` : base;
    }
    usedSlugs.add(slug);

    const counts = emptyCounts();
    let updatedAt: string | null = null;
    for (const resource of draft.resources) {
      counts[resource.kind] += 1;
      updatedAt = latest(updatedAt, resource.modifiedAt);
      resource.subjectSlug = slug;
    }

    const sortRank: Record<ResourceKind, number> = {
      notes: 0,
      slides: 1,
      "question-papers": 2,
      assignments: 3,
      "important-questions": 4,
      other: 5,
    };
    draft.resources.sort((a, b) => {
      const rank = sortRank[a.kind] - sortRank[b.kind];
      if (rank !== 0) return rank;
      return a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
    });

    subjects.push({
      slug,
      name,
      code,
      index: 0,
      folderPath: draft.folderPath,
      resources: draft.resources,
      resourceCount: draft.resources.length,
      counts,
      updatedAt,
    });
  }

  subjects.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
  subjects.forEach((subject, i) => {
    subject.index = i + 1;
  });

  // Attach question papers (and other files from exam branches) to their subject.
  const unfiled: Resource[] = [];
  for (const folder of contentFolders) {
    if (!folder.paper) continue;
    for (const file of folder.files) {
      const subject = subjects.find((candidate) => matchesSubject(candidate, file));
      const resource = toResource(file, classify(file.name, file.path, true));
      if (subject) {
        resource.subjectSlug = subject.slug;
        subject.resources.push(resource);
        subject.counts[resource.kind] += 1;
        subject.resourceCount += 1;
        subject.updatedAt = latest(subject.updatedAt, resource.modifiedAt);
      } else {
        unfiled.push(resource);
      }
    }
  }

  for (const subject of subjects) {
    const sortRank: Record<ResourceKind, number> = {
      notes: 0,
      slides: 1,
      "question-papers": 2,
      assignments: 3,
      "important-questions": 4,
      other: 5,
    };
    subject.resources.sort((a, b) => {
      const rank = sortRank[a.kind] - sortRank[b.kind];
      if (rank !== 0) return rank;
      if (a.kind === "question-papers" && b.kind === "question-papers") {
        const folder = a.folderPath.join("/").localeCompare(b.folderPath.join("/"));
        if (folder !== 0) return folder;
      }
      return a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
    });
  }

  let source: DriveSource = "public-folder";
  const allNodes: DriveNode[] = [];
  const collect = (node: DriveNode) => {
    allNodes.push(node);
    node.children.forEach(collect);
  };
  collect(root);
  if (allNodes.some((node) => node.source === "google-drive-api")) source = "google-drive-api";

  return {
    rootName: root.name,
    source,
    subjects,
    unfiled,
    totalResources: subjects.reduce((sum, subject) => sum + subject.resourceCount, 0) + unfiled.length,
    generatedAt: new Date().toISOString(),
  };
}

/** Fetches the Drive tree and builds the library. Never throws; returns an error instead. */
export async function getLibrary(): Promise<{ data: LibraryData; error: string | null }> {
  try {
    const tree = await getDriveTree();
    return { data: buildLibrary(tree), error: null };
  } catch (error) {
    console.error("[library] Could not build the library from Google Drive:", error);
    const message = error instanceof Error ? error.message : "Unknown Google Drive error.";
    return {
      data: {
        rootName: "SOAI Library",
        source: "public-folder",
        subjects: [],
        unfiled: [],
        totalResources: 0,
        generatedAt: new Date().toISOString(),
      },
      error: message,
    };
  }
}

export async function getSubject(slug: string): Promise<{ subject: Subject | null; error: string | null }> {
  const { data, error } = await getLibrary();
  return { subject: data.subjects.find((item) => item.slug === slug) ?? null, error };
}

export function kindsForSubject(subject: Subject): ResourceKind[] {
  return KIND_ORDER.filter((kind) => subject.counts[kind] > 0);
}

/* -------------------------------------------------------------------------- */
/* Search                                                                     */
/* -------------------------------------------------------------------------- */

export interface ResourceHit extends Resource {
  subject: { slug: string; name: string; code: string; index: number } | null;
}

export interface SearchResults {
  query: string;
  subjects: Subject[];
  resources: ResourceHit[];
  total: number;
}

export function searchLibrary(data: LibraryData, rawQuery: string, limit = 40): SearchResults {
  const query = rawQuery.trim().toLowerCase();
  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { query, subjects: [], resources: [], total: 0 };

  const subjectHits: Array<{ subject: Subject; score: number }> = [];
  for (const subject of data.subjects) {
    const haystack = [
      subject.name,
      subject.code,
      subject.slug,
      subject.folderPath.join(" "),
      ...kindsForSubject(subject).map((kind) => KIND_LABELS[kind]),
      subject.resources.map((resource) => `${resource.title} ${resource.unit ?? ""} ${resource.name}`).join(" "),
    ]
      .join(" ")
      .toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) continue;
    const name = subject.name.toLowerCase();
    const code = subject.code.toLowerCase();
    let score = 10;
    if (code && tokens.includes(code)) score += 60;
    if (name.startsWith(query)) score += 40;
    else if (name.includes(query)) score += 25;
    if (subject.slug === query) score += 80;
    subjectHits.push({ subject, score });
  }
  subjectHits.sort((a, b) => b.score - a.score || a.subject.index - b.subject.index);

  const resourceHits: Array<{ hit: ResourceHit; score: number }> = [];
  const consider = (resource: Resource, subject: Subject | null) => {
    const haystack = [
      resource.title,
      resource.name,
      resource.unit ?? "",
      KIND_LABELS[resource.kind],
      resource.folderPath.join(" "),
      subject?.name ?? "",
      subject?.code ?? "",
    ]
      .join(" ")
      .toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) return;
    const title = resource.title.toLowerCase();
    let score = 10;
    if (tokenStartMatch(title, tokens)) score += 30;
    if (resource.title.toLowerCase() === query || resource.name.toLowerCase() === query) score += 50;
    if (resource.unit && query.includes(resource.unit.toLowerCase())) score += 20;
    if (subject?.code && tokens.includes(subject.code.toLowerCase())) score += 15;
    resourceHits.push({
      hit: { ...resource, subject: subject ? { slug: subject.slug, name: subject.name, code: subject.code, index: subject.index } : null },
      score,
    });
  };

  for (const subject of data.subjects) {
    for (const resource of subject.resources) consider(resource, subject);
  }
  for (const resource of data.unfiled) consider(resource, null);

  resourceHits.sort((a, b) => b.score - a.score || a.hit.title.localeCompare(b.hit.title, "en", { numeric: true }));

  return {
    query,
    subjects: subjectHits.slice(0, 6).map((entry) => entry.subject),
    resources: resourceHits.slice(0, limit).map((entry) => entry.hit),
    total: resourceHits.length,
  };
}

function tokenStartMatch(title: string, tokens: string[]): boolean {
  const words = title.split(/[^a-z0-9.]+/i).filter(Boolean);
  return tokens.some((token) => words.some((word) => word.toLowerCase().startsWith(token)));
}

export const EMPTY_LIBRARY: LibraryData = {
  rootName: "SOAI Library",
  source: "public-folder",
  subjects: [],
  unfiled: [],
  totalResources: 0,
  generatedAt: new Date(0).toISOString(),
};
