import type { NextRequest } from "next/server";
import { getLibrary } from "@/lib/library";

/**
 * Same-origin PDF proxy.
 *
 * Google's download hosts answer CORS `fetch()` requests with 403, so the
 * browser cannot read Drive bytes directly. This route streams a Drive file
 * through the server (with Range support so pdf.js can page in large files).
 * Only file IDs that exist in the indexed Drive folder are served.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_PATTERN = /^[A-Za-z0-9_-]{16,80}$/;
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!ID_PATTERN.test(id)) {
    return new Response("Not found", { status: 404 });
  }

  const { data } = await getLibrary();
  const resource =
    data.subjects.flatMap((subject) => subject.resources).find((item) => item.id === id) ??
    data.unfiled.find((item) => item.id === id);

  if (!resource) {
    return new Response("Not found", { status: 404 });
  }

  const upstreamHeaders: Record<string, string> = { "user-agent": BROWSER_UA };
  const range = request.headers.get("range");
  if (range) upstreamHeaders.range = range;

  let upstream: Response;
  try {
    upstream = await fetch(
      `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,
      { headers: upstreamHeaders, redirect: "follow", cache: "no-store" },
    );
  } catch {
    return new Response("Google Drive could not be reached.", { status: 502 });
  }

  if (!upstream.ok || !upstream.body) {
    return new Response("Google Drive returned an error for this file.", {
      status: upstream.status === 404 ? 404 : 502,
    });
  }

  const headers = new Headers();
  // Google labels the body as application/octet-stream; send the real type.
  headers.set("Content-Type", resource.mimeType || upstream.headers.get("content-type") || "application/octet-stream");
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", upstream.headers.get("accept-ranges") ?? "bytes");
  headers.set(
    "Content-Disposition",
    `inline; filename*=UTF-8''${encodeURIComponent(resource.name)}`,
  );
  headers.set("Cache-Control", "public, max-age=300, stale-while-revalidate=600");

  return new Response(upstream.body, { status: upstream.status, headers });
}
