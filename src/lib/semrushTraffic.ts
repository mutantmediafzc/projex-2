/**
 * Server-only: Semrush's estimated monthly organic (Google) visits for a few domains, one database.
 * Optional: runs only when SEMRUSH_API_KEY is set. domain_rank costs about 10 API units per domain.
 */
export async function semrushTraffic(domains: string[], database = "ae") {
  const key = process.env.SEMRUSH_API_KEY;
  if (!key) return null;
  const rows: { domain: string; organicTraffic: number | null; organicKeywords: number | null }[] = [];
  for (const domain of [...new Set(domains)]) {
    const url = `https://api.semrush.com/?type=domain_rank&key=${encodeURIComponent(key)}&export_columns=Dn,Or,Ot&domain=${encodeURIComponent(domain)}&database=${encodeURIComponent(database)}`;
    try {
      const text = await (await fetch(url)).text();
      // "Domain;Organic Keywords;Organic Traffic\nexample.com;123;456" or "ERROR 50 :: NOTHING FOUND"
      const line = text.trim().split("\n")[1];
      const cells = line ? line.split(";") : [];
      rows.push({ domain, organicKeywords: cells[1] ? Number(cells[1]) : null, organicTraffic: cells[2] ? Number(cells[2]) : text.includes("NOTHING FOUND") ? 0 : null });
    } catch {
      rows.push({ domain, organicKeywords: null, organicTraffic: null });
    }
  }
  return { database, rows };
}
