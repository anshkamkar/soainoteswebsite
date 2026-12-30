import { NextResponse, type NextRequest } from "next/server";
import { getLibrary, searchLibrary } from "@/lib/library";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? "";
  const trimmed = query.trim().slice(0, 120);

  if (trimmed.length < 2) {
    return NextResponse.json(
      { query: trimmed, subjects: [], resources: [], total: 0, error: null },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
    );
  }

  const { data, error } = await getLibrary();
  const results = searchLibrary(data, trimmed);

  return NextResponse.json(
    { ...results, error },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900" } },
  );
}
