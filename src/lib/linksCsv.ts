/**
 * Browser-safe: reads a backlinks export (Bing Webmaster "Backlinks > Domains > Download all",
 * or Search Console "Links > Top linking sites > Export") into { domain, links } rows.
 */
export function parseLinksCsv(text: string): { source: string; rows: { domain: string; links: number }[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { source: "Uploaded export", rows: [] };
  const split = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if ((ch === "," || ch === "\t") && !quoted) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const header = split(lines[0]).map((h) => h.toLowerCase());
  const source = header.some((h) => h.includes("linking pages") || h.includes("top linking sites")) ? "Google Search Console export" : header.some((h) => h.includes("source domain") || h.includes("backlink")) ? "Bing Webmaster export" : "Uploaded export";
  const looksLikeDomain = (v: string) => /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(v);
  const hasHeader = !looksLikeDomain(split(lines[0])[0] ?? "");
  let domainCol = header.findIndex((h) => /domain|site/.test(h));
  let countCol = header.findIndex((h) => /count|links|pages/.test(h) && !/target/.test(h));
  const rows: { domain: string; links: number }[] = [];
  for (const line of lines.slice(hasHeader ? 1 : 0)) {
    const cells = split(line);
    if (domainCol < 0) domainCol = cells.findIndex(looksLikeDomain);
    if (countCol < 0) countCol = cells.findIndex((c, i) => i !== domainCol && /^\d[\d,]*$/.test(c));
    const raw = cells[domainCol] ?? "";
    if (!looksLikeDomain(raw)) continue;
    const domain = raw.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");
    const links = Number((cells[countCol] ?? "1").replace(/,/g, "")) || 1;
    rows.push({ domain, links });
  }
  return { source, rows };
}
