/**
 * Server-only: Open PageRank (free, 0-10, built from Common Crawl's link graph), the free stand-in for Semrush's Authority Score.
 * OPEN_PAGERANK_KEY comes from a free DomCop account. Not comparable with Semrush's 0-100 scale.
 */
export async function openPageRank(domains: string[]) {
  const key = process.env.OPEN_PAGERANK_KEY;
  if (!key) throw new Error("Authority score is not connected yet: OPEN_PAGERANK_KEY is missing from Cream's settings.");
  const clean = [...new Set(domains.map((d) => d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase()).filter(Boolean))].slice(0, 100);
  const params = new URLSearchParams();
  clean.forEach((d) => params.append("domains[]", d));
  const response = await fetch(`https://openpagerank.com/api/v1.0/getPageRank?${params}`, { headers: { "API-OPR": key } });
  const payload = (await response.json()) as { response?: { domain: string; page_rank_decimal?: number | string; rank?: string; status_code: number }[]; error?: string };
  if (!response.ok || !payload.response) throw new Error(`Open PageRank: ${payload.error ?? response.status}`);
  return payload.response.map((r) => ({
    domain: r.domain,
    score: r.status_code === 200 && r.page_rank_decimal !== undefined ? Number(r.page_rank_decimal) : null,
    rank: r.rank ? Number(r.rank) : null,
  }));
}
