/**
 * Browser-safe readers for the files the team downloads each month:
 * Bing Webmaster backlinks (Backlinks > Domains > Download all, also "Backlinks To Any Site" for a competitor),
 * Search Console "Top linking sites", and Bing AI Performance (the chart's Download, and Download all for Pages and Grounding Queries).
 */

export function splitCsvLine(line: string) {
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
}

const looksLikeDomain = (v: string) => /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(v);
const num = (v: string | undefined) => Number(String(v ?? "").replace(/[,%\s]/g, "")) || 0;

function rowsOf(text: string) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  return { header: lines.length ? splitCsvLine(lines[0]).map((h) => h.toLowerCase()) : [], body: lines.slice(1).map(splitCsvLine), first: lines[0] ?? "" };
}

export function parseLinksCsv(text: string): { source: string; rows: { domain: string; links: number }[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { source: "Uploaded export", rows: [] };
  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const source = header.some((h) => h.includes("linking pages") || h.includes("top linking sites")) ? "Google Search Console export" : header.some((h) => h.includes("source domain") || h.includes("backlink")) ? "Bing Webmaster export" : "Uploaded export";
  const hasHeader = !looksLikeDomain(splitCsvLine(lines[0])[0] ?? "");
  let domainCol = header.findIndex((h) => /domain|site/.test(h));
  let countCol = header.findIndex((h) => /count|links|pages/.test(h) && !/target/.test(h));
  const rows: { domain: string; links: number }[] = [];
  for (const line of lines.slice(hasHeader ? 1 : 0)) {
    const cells = splitCsvLine(line);
    if (domainCol < 0) domainCol = cells.findIndex(looksLikeDomain);
    if (countCol < 0) countCol = cells.findIndex((c, i) => i !== domainCol && /^\d[\d,]*$/.test(c));
    const raw = cells[domainCol] ?? "";
    if (!looksLikeDomain(raw)) continue;
    const domain = raw.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");
    rows.push({ domain, links: num(cells[countCol] ?? "1") || 1 });
  }
  return { source, rows };
}

/**
 * Which way round a file's slashed dates are. Bing exports US dates (12/5/2026 = 5 December), so a
 * file is read month-first unless one of its dates can only be day-first (a first number above 12).
 */
function slashOrder(values: string[]): "mdy" | "dmy" {
  for (const v of values) {
    const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/\d{4}/);
    if (m && Number(m[1]) > 12) return "dmy";
  }
  return "mdy";
}

/** "September 24, 2026", "9/24/2026", "24/09/2026" or "2026-09-24" to "2026-09-24". Impossible dates are dropped, not rolled over. */
function isoDate(v: string, order: "mdy" | "dmy" = "mdy") {
  const t = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const slash = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slash) {
    const [day, month] = order === "dmy" ? [Number(slash[1]), Number(slash[2])] : [Number(slash[2]), Number(slash[1])];
    const year = Number(slash[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (month < 1 || month > 12 || d.getUTCDate() !== day) return null;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type AiDaily = { date: string; citations: number; pages: number };
export type AiPage = { url: string; citations: number };
export type AiQuery = { q: string; intent?: string; topic?: string; citations: number; share?: string };

export type BingFile =
  | { kind: "links"; source: string; rows: { domain: string; links: number }[] }
  | { kind: "ai_daily"; rows: AiDaily[] }
  | { kind: "ai_pages"; rows: AiPage[] }
  | { kind: "ai_queries"; rows: AiQuery[] }
  | { kind: "unknown" };

/** Works out which export a file is from its column names. */
export function readBingFile(text: string): BingFile {
  const { header, body } = rowsOf(text);
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const citations = col(/citation(?!.*share)/);
  if (header.some((h) => /grounding|query/.test(h)) && citations >= 0) {
    const q = col(/grounding|query/);
    const intent = col(/intent/);
    const topic = col(/topic/);
    const share = col(/share/);
    return {
      kind: "ai_queries",
      rows: body.filter((r) => r[q]).map((r) => ({ q: r[q], intent: intent >= 0 ? r[intent] : undefined, topic: topic >= 0 ? r[topic] : undefined, citations: num(r[citations]), share: share >= 0 ? r[share] : undefined })),
    };
  }
  if (col(/^date|day/) >= 0 && citations >= 0) {
    const date = col(/^date|day/);
    const pages = col(/cited pages|pages/);
    const order = slashOrder(body.map((r) => r[date] ?? ""));
    return {
      kind: "ai_daily",
      rows: body.map((r) => ({ date: isoDate(r[date] ?? "", order), citations: num(r[citations]), pages: pages >= 0 ? num(r[pages]) : 0 })).filter((r): r is AiDaily => !!r.date),
    };
  }
  if (col(/url|page/) >= 0 && citations >= 0) {
    const url = col(/url|page/);
    return { kind: "ai_pages", rows: body.filter((r) => r[url]).map((r) => ({ url: r[url], citations: num(r[citations]) })) };
  }
  const links = parseLinksCsv(text);
  return links.rows.length ? { kind: "links", ...links } : { kind: "unknown" };
}
