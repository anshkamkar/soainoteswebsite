/**
 * Google Drive integration.
 *
 * Two listing backends are supported:
 *  1. The official Google Drive API v3 (used when GOOGLE_DRIVE_API_KEY is set).
 *  2. The public "anyone with the link" folder listing, used as a fallback when
 *     no API key is configured or the key is invalid.
 *
 * Both backends return the same recursive tree, so the rest of the app does not
 * care where the listing came from. Folder listings are cached with Next's data
 * cache (fetch `revalidate`) and an in-process TTL cache, so new uploads appear
 * without a rebuild.
 */

export type DriveSource = "google-drive-api" | "public-folder";

export interface DriveNode {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  modifiedAt: string | null;
  size: number | null;
  /** Folder names from the indexed root (exclusive) down to this node's parent. */
  path: string[];
  children: DriveNode[];
  source: DriveSource;
}

export class DriveError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "DriveError";
    this.status = status;
  }
}

const FOLDER_MIME = "application/vnd.google-apps.folder";
const DEFAULT_ROOT_ID = "186fxyuGl_kNW9ogLg_B7_fXepHrVATSJ";
const MAX_DEPTH = 6;
const MAX_CHILDREN_PER_FOLDER = 1000;
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

function envInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/** Seconds a folder listing stays cached. Defaults to 5 minutes. */
export function driveCacheSeconds(): number {
  return envInt("DRIVE_CACHE_SECONDS", 300);
}

export function driveRootId(): string {
  return process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || DEFAULT_ROOT_ID;
}

interface RawItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedAt: string | null;
  size: number | null;
}

interface Listing {
  title?: string;
  items: RawItem[];
  source: DriveSource;
}

function toIso(value: unknown): string | null {
  if (typeof value === "string") {
    const time = Date.parse(value);
    return Number.isNaN(time) ? null : new Date(time).toISOString();
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return new Date(value).toISOString();
  }
  return null;
}

function toSize(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
}

function naturalSort(a: RawItem, b: RawItem): number {
  const folderDelta = Number(b.mimeType === FOLDER_MIME) - Number(a.mimeType === FOLDER_MIME);
  if (folderDelta !== 0) return folderDelta;
  return a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
}

/* -------------------------------------------------------------------------- */
/* Official Google Drive API v3                                               */
/* -------------------------------------------------------------------------- */

async function listFolderViaApi(folderId: string, apiKey: string): Promise<RawItem[]> {
  const items: RawItem[] = [];
  let pageToken: string | undefined;
  let pages = 0;

  do {
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType, modifiedTime, size)",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      key: apiKey,
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { accept: "application/json" },
      next: { revalidate: driveCacheSeconds() },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new DriveError(
        `Google Drive API returned ${res.status} for folder ${folderId}. ${body.slice(0, 180)}`.trim(),
        res.status,
      );
    }

    const payload = (await res.json()) as {
      nextPageToken?: string;
      files?: Array<{ id: string; name: string; mimeType: string; modifiedTime?: string; size?: string }>;
    };

    for (const file of payload.files ?? []) {
      items.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType || "application/octet-stream",
        modifiedAt: toIso(file.modifiedTime),
        size: toSize(file.size),
      });
    }

    pageToken = payload.nextPageToken;
    pages += 1;
  } while (pageToken && pages < 20);

  return items;
}

/* -------------------------------------------------------------------------- */
/* Public folder listing (fallback without an API key)                        */
/* -------------------------------------------------------------------------- */

function decodeDriveBlob(blob: string): string {
  return blob.replace(/\\x([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

async function listFolderPublic(folderId: string): Promise<{ title?: string; items: RawItem[] }> {
  const res = await fetch(`https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}?usp=sharing&hl=en`, {
    headers: { "user-agent": BROWSER_UA, accept: "text/html" },
    next: { revalidate: driveCacheSeconds() },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new DriveError(
      `Could not read the public Drive folder ${folderId} (HTTP ${res.status}). Check that the folder is shared as "Anyone with the link can view".`,
      res.status,
    );
  }

  const html = await res.text();
  const titleMatch = html.match(/<title>([^<]*)<\/title>/);
  const title = titleMatch ? titleMatch[1].replace(/\s*-\s*Google Drive\s*$/i, "").trim() : undefined;

  const blob = html.match(/_DRIVE_ivd'\]\s*=\s*'([\s\S]*?)';/);
  if (!blob) {
    throw new DriveError(
      `The public listing of folder ${folderId} did not contain a file index. The folder may be private or the Drive page layout changed.`,
    );
  }

  const parsed = JSON.parse(decodeDriveBlob(blob[1])) as unknown[];
  const rows = (Array.isArray(parsed[0]) ? parsed[0] : []) as unknown[][];

  const items: RawItem[] = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const id = row[0];
    const name = row[2];
    const mimeType = row[3];
    if (typeof id !== "string" || typeof name !== "string") continue;
    items.push({
      id,
      name,
      mimeType: typeof mimeType === "string" && mimeType ? mimeType : "application/octet-stream",
      modifiedAt: toIso(row[9]),
      size: toSize(row[13]),
    });
  }

  return { title, items };
}

/* -------------------------------------------------------------------------- */
/* Tree discovery                                                             */
/* -------------------------------------------------------------------------- */

async function listFolder(folderId: string): Promise<Listing> {
  const apiKey = process.env.GOOGLE_DRIVE_API_KEY?.trim();

  if (apiKey) {
    try {
      return { items: await listFolderViaApi(folderId, apiKey), source: "google-drive-api" };
    } catch (error) {
      console.warn(
        `[drive] Drive API listing failed for ${folderId}; falling back to the public listing.`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  const { title, items } = await listFolderPublic(folderId);
  return { title, items, source: "public-folder" };
}

async function buildNode(
  raw: RawItem,
  path: string[],
  depth: number,
  seen: Set<string>,
): Promise<DriveNode> {
  const isFolder = raw.mimeType === FOLDER_MIME;
  const node: DriveNode = {
    id: raw.id,
    name: raw.name,
    mimeType: raw.mimeType,
    isFolder,
    modifiedAt: raw.modifiedAt,
    size: raw.size,
    path,
    children: [],
    source: "public-folder",
  };

  if (!isFolder || depth >= MAX_DEPTH || seen.has(raw.id)) return node;

  seen.add(raw.id);
  const listing = await listFolder(raw.id);
  node.source = listing.source;
  if (depth === 0 && listing.title) node.name = listing.title;

  const childPath = depth === 0 ? [] : [...path, raw.name];
  const children = [...listing.items].sort(naturalSort).slice(0, MAX_CHILDREN_PER_FOLDER);
  for (const child of children) {
    node.children.push(await buildNode(child, childPath, depth + 1, seen));
  }
  return node;
}

interface CacheEntry {
  tree: DriveNode;
  at: number;
  rootId: string;
}

const globalStore = globalThis as typeof globalThis & { __soaiDriveTreeCache?: CacheEntry };

/** Returns the full recursive tree of the indexed Drive folder. */
export async function getDriveTree(): Promise<DriveNode> {
  const rootId = driveRootId();
  const ttlMs = driveCacheSeconds() * 1000;
  const cached = globalStore.__soaiDriveTreeCache;
  if (cached && cached.rootId === rootId && Date.now() - cached.at < ttlMs) {
    return cached.tree;
  }

  const root = await buildNode(
    { id: rootId, name: "SOAI Library", mimeType: FOLDER_MIME, modifiedAt: null, size: null },
    [],
    0,
    new Set<string>(),
  );

  globalStore.__soaiDriveTreeCache = { tree: root, at: Date.now(), rootId };
  return root;
}
