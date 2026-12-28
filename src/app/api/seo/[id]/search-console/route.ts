import { NextRequest, NextResponse } from "next/server";
import { creamUser } from "@/lib/social/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cruxKey, cruxOrigin, inspectMany, inspectUrl, listSitemaps, sitemapUrls } from "@/lib/google/searchConsoleTools";

export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

async function propertyOf(id: string) {
  const { data } = await supabaseAdmin.from("seo_report_settings").select("gsc_property").eq("client_id", id).maybeSingle();
  return (data?.gsc_property as string | null) ?? null;
}

/** The site's origin: from its sitemaps when it has any, otherwise from the property. */
async function originOf(property: string) {
  const sitemaps = await listSitemaps(property).catch(() => []);
  if (sitemaps[0]) return new URL(sitemaps[0].path).origin;
  if (property.startsWith("sc-domain:")) return `https://${property.slice(10)}`;
  return new URL(property).origin;
}

const fail = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read Search Console." }, { status: 502 });

/** GET ?view=sitemaps | pages[&limit=] | vitals | https — the Search Console reports beyond Performance. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const property = await propertyOf(id);
  if (!property) return NextResponse.json({ error: "Add this client's Search Console property in Settings first." }, { status: 400 });
  const view = request.nextUrl.searchParams.get("view");

  try {
    if (view === "sitemaps") return NextResponse.json({ property, sitemaps: await listSitemaps(property) });

    if (view === "pages") {
      const limit = Math.min(300, Math.max(10, Number(request.nextUrl.searchParams.get("limit")) || 100));
      const all = await sitemapUrls(property);
      const { results, failed } = await inspectMany(property, all.slice(0, limit));
      const groups = new Map<string, string[]>();
      for (const r of results) {
        const key = r.verdict === "PASS" ? `Indexed|${r.coverageState}` : `Not indexed|${r.coverageState}`;
        groups.set(key, [...(groups.get(key) ?? []), r.url]);
      }
      return NextResponse.json({
        property,
        inSitemaps: all.length,
        checked: results.length,
        indexed: results.filter((r) => r.verdict === "PASS").length,
        groups: [...groups.entries()]
          .map(([key, urls]) => ({ indexed: key.startsWith("Indexed"), reason: key.split("|")[1], urls }))
          .sort((a, b) => Number(a.indexed) - Number(b.indexed) || b.urls.length - a.urls.length),
        pages: results.map((r) => ({ url: r.url, verdict: r.verdict, coverageState: r.coverageState, lastCrawlTime: r.lastCrawlTime, googleCanonical: r.googleCanonical })),
        failed,
      });
    }

    if (view === "vitals") {
      const origin = await originOf(property);
      if (!cruxKey()) return NextResponse.json({ origin, missingKey: true });
      const [phone, desktop] = await Promise.all([cruxOrigin(origin, "PHONE"), cruxOrigin(origin, "DESKTOP")]);
      return NextResponse.json({ origin, phone, desktop });
    }

    if (view === "https") {
      const origin = await originOf(property);
      const host = new URL(origin).host;
      const all = await sitemapUrls(property);
      const httpRequest = await fetch(`http://${host}/`, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000) }).catch(() => null);
      const location = httpRequest?.headers.get("location") ?? "";
      const httpsRequest = await fetch(`https://${host}/`, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000) }).catch(() => null);
      return NextResponse.json({
        origin,
        inSitemaps: all.length,
        httpsUrls: all.filter((u) => u.startsWith("https://")).length,
        httpUrls: all.filter((u) => u.startsWith("http://")),
        httpRedirects: Boolean(httpRequest && httpRequest.status >= 300 && httpRequest.status < 400 && location.startsWith("https://")),
        httpStatus: httpRequest?.status ?? null,
        httpLocation: location || null,
        httpsStatus: httpsRequest?.status ?? null,
      });
    }

    return NextResponse.json({ error: "Unknown view." }, { status: 400 });
  } catch (error) {
    return fail(error);
  }
}

/** POST {url}: the URL Inspection tool for one page. */
export async function POST(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const property = await propertyOf(id);
  if (!property) return NextResponse.json({ error: "Add this client's Search Console property in Settings first." }, { status: 400 });
  const { url } = (await request.json().catch(() => ({}))) as { url?: string };
  if (!url || !/^https?:\/\//.test(url)) return NextResponse.json({ error: "Enter a full page address, starting with https://." }, { status: 400 });
  try {
    return NextResponse.json({ result: await inspectUrl(property, url.trim()) });
  } catch (error) {
    return fail(error);
  }
}
