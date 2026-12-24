/**
 * Server-only: Open PageRank by Keywords Everywhere (0-10, built from Common Crawl's link graph),
 * the stand-in for Semrush's Authority Score. Not comparable with Semrush's 0-100 scale.
 * OPEN_PAGERANK_KEY is an opr_live_... key from keywordseverywhere.com/account/openpagerank.
 * Free keys only work from one registered IP address, so Cream (on Vercel) needs a key from a paid plan.
 */
export async function openPageRank(domains: string[]) {
  const key = process.env.OPEN_PAGERANK_KEY;
  if (!key) throw new Error("Authority score is not connected yet: OPEN_PAGERANK_KEY is missing from Cream's settings.");
  const clean = [...new Set(domains.map((d) => d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase()).filter(Boolean))].slice(0, 100);
  const response = await fetch("https://openpagerank.keywordseverywhere.com/v1/domains/bulk", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ domains: clean, include_history: true }),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    results?: { domain: string; found: boolean; open_page_rank: number | null; rank?: number | null; referring_domains?: number | null; history?: { date: string; open_page_rank: number }[] }[];
    error?: { type?: string; message?: string };
  };
  if (!response.ok || !payload.results) throw new Error(`Open PageRank: ${payload.error?.message ?? response.status}`);
  return clean.map((domain) => {
    const r = payload.results!.find((x) => x.domain === domain);
    return {
      domain,
      score: r?.found ? r.open_page_rank : null,
      rank: r?.rank ?? null,
      referringDomains: r?.referring_domains ?? null,
      history: (r?.history ?? []).slice(-6),
    };
  });
}
