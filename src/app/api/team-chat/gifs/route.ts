import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** Team chat GIF search through GIPHY. Off until GIPHY_API_KEY is set in Vercel. Signed-in staff only. */
export async function GET(request: NextRequest) {
  const key = process.env.GIPHY_API_KEY;
  if (!key) return NextResponse.json({ enabled: false, gifs: [] });

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  const query = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 50);
  const params = new URLSearchParams({ api_key: key, limit: "24", rating: "pg", bundle: "messaging_non_clips" });
  if (query) params.set("q", query);
  const url = `https://api.giphy.com/v1/gifs/${query ? "search" : "trending"}?${params.toString()}`;
  const response = await fetch(url, { next: { revalidate: query ? 300 : 900 } });
  if (!response.ok) return NextResponse.json({ enabled: true, gifs: [], error: "GIPHY didn't answer. Try again." }, { status: 502 });
  const body = (await response.json()) as { data?: { id: string; title: string; images: Record<string, { url: string; width: string; height: string }> }[] };
  const gifs = (body.data ?? [])
    .map((gif) => {
      const preview = gif.images.fixed_width_small ?? gif.images.fixed_width;
      const full = gif.images.fixed_width ?? gif.images.downsized ?? gif.images.original;
      return preview && full ? { id: gif.id, title: gif.title, preview: preview.url, url: full.url, width: Number(full.width), height: Number(full.height) } : null;
    })
    .filter(Boolean);
  return NextResponse.json({ enabled: true, gifs });
}
