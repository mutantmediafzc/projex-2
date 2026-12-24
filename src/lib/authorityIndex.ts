import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Server-only: the Authority Index (0-100), Cream's own link-based score.
 * Base: the domain's position in Common Crawl's domain web graph (harmonic centrality and PageRank),
 * on a log scale, calibrated once against Semrush Authority Scores.
 * Clients also move monthly with the change in their (non-spam) linking domains since the release.
 */

export const domainOf = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "");

type RankRow = { domain: string; release: string; release_total: number; hc_pos: number | null; pr_pos: number | null };

/** Raw 0-1 strength from graph positions: 1 = top of the web, 0 = bottom. */
export function rawStrength(row: Pick<RankRow, "hc_pos" | "pr_pos" | "release_total">) {
  const total = Math.log10(Math.max(row.release_total, 10));
  const parts = [row.hc_pos, row.pr_pos].filter((p): p is number => typeof p === "number" && p > 0).map((p) => 1 - Math.log10(p) / total);
  if (!parts.length) return null;
  return Math.max(0, Math.min(1, parts.reduce((s, x) => s + x, 0) / parts.length));
}

export async function calibration() {
  const { data } = await supabaseAdmin.from("seo_authority_calibration").select("slope, intercept").eq("id", "default").maybeSingle();
  return { slope: Number(data?.slope ?? 100), intercept: Number(data?.intercept ?? 0) };
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Latest two releases' scores for each domain (for the comparison table and its change column). */
export async function authorityFor(domains: string[]) {
  const clean = [...new Set(domains.map(domainOf).filter(Boolean))];
  const cal = await calibration();
  const { data } = await supabaseAdmin.from("seo_authority_ranks").select("domain, release, release_total, hc_pos, pr_pos, loaded_at").in("domain", clean);
  const { data: releases } = await supabaseAdmin.from("seo_authority_ranks").select("release").order("release", { ascending: false }).limit(5000);
  const ordered = [...new Set((releases ?? []).map((r) => r.release as string))].sort().reverse();
  const latest = ordered[0] ?? null;
  const previous = ordered[1] ?? null;
  const score = (domain: string, release: string | null) => {
    if (!release) return null;
    const row = (data ?? []).find((r) => r.domain === domain && r.release === release) as RankRow | undefined;
    if (!row) return null;
    const raw = rawStrength(row);
    return raw === null ? null : clamp(cal.slope * raw + cal.intercept);
  };
  // A domain the score or link job hasn't looked up yet (a new client or competitor) is still updating.
  const waiting = new Set(await pendingDomains(clean, latest));
  return {
    release: latest,
    domains: clean.map((domain) => {
      const now = score(domain, latest);
      const before = score(domain, previous);
      return { domain, score: now, previous: before, change: now !== null && before !== null ? now - before : null, pending: waiting.has(domain) };
    }),
  };
}

/** Domains not yet looked up in the latest release of the score job or the link job (both run hourly for new domains). */
export async function pendingDomains(domains: string[], ranksRelease?: string | null) {
  const clean = [...new Set(domains.map(domainOf).filter(Boolean))];
  if (!clean.length) return [];
  const latestOf = async (table: string) => {
    const { data } = await supabaseAdmin.from(table).select("release").order("release", { ascending: false }).limit(1).maybeSingle();
    return (data?.release as string | undefined) ?? null;
  };
  const [rankRel, linkRel] = await Promise.all([ranksRelease !== undefined ? ranksRelease : latestOf("seo_authority_ranks"), latestOf("seo_link_graph")]);
  const have = async (table: string, release: string | null) => {
    if (!release) return new Set<string>();
    const { data } = await supabaseAdmin.from(table).select("domain").eq("release", release).in("domain", clean);
    return new Set((data ?? []).map((r) => r.domain as string));
  };
  const [ranked, linked] = await Promise.all([have("seo_authority_ranks", rankRel), have("seo_link_graph", linkRel)]);
  return clean.filter((d) => !ranked.has(d) || !linked.has(d));
}

/**
 * Client's monthly Authority Index: the release score moved by the change in non-spam linking domains
 * since the month the release was loaded. Capped at +/-10 between releases.
 */
export function monthlyIndex(base: number | null, linkingNow: number | null, linkingAtRelease: number | null) {
  if (base === null) return null;
  if (linkingNow === null || linkingAtRelease === null) return base;
  const adj = 4 * Math.log2((linkingNow + 1) / (linkingAtRelease + 1));
  return clamp(base + Math.max(-10, Math.min(10, adj)));
}
