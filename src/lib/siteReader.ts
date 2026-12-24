/** Server-only: what a client's website says it does, read from its home page and sitemap. */
const strip = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();

async function get(url: string) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; CreamBot/1.0)" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
  return res.ok ? res.text() : "";
}

/** What the client's website says it does: page title, description, headings and the page addresses in its sitemap. */
export async function readWebsite(website: string) {
  const home = website.startsWith("http") ? website : `https://${website}`;
  const out: { title?: string; description?: string; headings: string[]; pages: string[] } = { headings: [], pages: [] };
  try {
    const html = await get(home);
    out.title = strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    out.description = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i)?.[1] ?? "";
    out.headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((m) => strip(m[1])).filter((t) => t && t.length < 140).slice(0, 40);
  } catch {}
  try {
    let xml = await get(new URL("/sitemap.xml", home).toString());
    const child = xml.includes("<sitemapindex") ? xml.match(/<loc>([^<]+)<\/loc>/i)?.[1] : null;
    if (child) xml = await get(child.trim());
    out.pages = [...xml.matchAll(/<loc>([^<]+)<\/loc>/gi)]
      .map((m) => {
        try {
          return decodeURIComponent(new URL(m[1].trim()).pathname).replace(/\/$/, "");
        } catch {
          return "";
        }
      })
      .filter(Boolean)
      .slice(0, 120);
  } catch {}
  return out;
}

