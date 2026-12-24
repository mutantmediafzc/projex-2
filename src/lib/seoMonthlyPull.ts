import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { searchConsoleMonth, searchConsoleAiMonth } from "@/lib/google/searchConsole";
import { analyticsMonth } from "@/lib/google/analytics";
import { crawlSite } from "@/lib/seoCrawler";
import { openPageRank } from "@/lib/openPageRank";
import { aiAnswerCheck } from "@/lib/aiAnswerCheck";

/** Server-only: pull one client's month from Search Console and GA4 and save it to seo_monthly_data. */

export function monthRange(month: string, today = new Date()) {
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const last = new Date(Date.UTC(y, m, 0));
  // Search Console lags by about two days; a month in progress runs to the latest full day.
  const yesterday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1));
  const end = (last < yesterday ? last : yesterday).toISOString().slice(0, 10);
  return { start, end, partial: last >= yesterday };
}

export async function pullClientMonth(clientId: string, month: string) {
  const { data: settings } = await supabaseAdmin.from("seo_report_settings").select("*").eq("client_id", clientId).maybeSingle();
  if (!settings) throw new Error("Add this client's website, Search Console and GA4 in the Settings tab first.");
  const { start, end, partial } = monthRange(month);
  const results: Record<string, "ok" | string> = {};

  async function saveFor(m: string, source: string, run: () => Promise<unknown>, record = true) {
    const range = monthRange(m);
    try {
      const data = await run();
      await supabaseAdmin.from("seo_monthly_data").upsert(
        { client_id: clientId, month: `${m}-01`, source, data: { ...(data as object), partial: range.partial }, error: null, fetched_at: new Date().toISOString() },
        { onConflict: "client_id,month,source" },
      );
      if (record) results[source] = "ok";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await supabaseAdmin.from("seo_monthly_data").upsert(
        { client_id: clientId, month: `${m}-01`, source, error: message, fetched_at: new Date().toISOString() },
        { onConflict: "client_id,month,source" },
      );
      if (record) results[source] = message;
    }
  }
  const save = (source: string, run: () => Promise<unknown>) => saveFor(month, source, run);

  const jobs: Promise<unknown>[] = [];
  const gsc = settings.gsc_property as string | null;
  const ga4 = settings.ga4_property_id ? String(settings.ga4_property_id) : null;
  const eventMap = (settings.ga4_event_map as Record<string, string[]>) ?? {};

  if (gsc) {
    jobs.push(save("gsc", () => searchConsoleMonth(gsc, start, end)));
    jobs.push(save("gsc_ai", () => searchConsoleAiMonth(gsc, start, end)));
  } else results.gsc = "No Search Console property set";
  if (ga4) jobs.push(save("ga4", () => analyticsMonth(ga4, start, end, eventMap)));
  else results.ga4 = "No GA4 property set";
  if (settings.website) {
    jobs.push(save("crawl", () => crawlSite(settings.website as string)));
    const domains = [settings.website as string, ...((settings.competitors as string[]) ?? [])];
    jobs.push(save("authority", async () => ({ domains: await openPageRank(domains) })));
  } else results.crawl = "No website set";
  const prompts = (settings.ai_prompts as string[]) ?? [];
  if (prompts.length && settings.website) {
    const { data: client } = await supabaseAdmin.from("social_projects").select("name, company:companies(name)").eq("id", clientId).maybeSingle();
    const company = (Array.isArray(client?.company) ? client?.company[0] : client?.company) as { name?: string } | null;
    jobs.push(
      save("ai_answers", () =>
        aiAnswerCheck({ clientName: company?.name || (client?.name as string) || "", website: settings.website as string, prompts, competitors: (settings.competitors as string[]) ?? [] }),
      ),
    );
  }

  // History for the comparisons: the previous month in full, and Google search totals for the six-month view.
  const { data: have } = await supabaseAdmin.from("seo_monthly_data").select("month, source").eq("client_id", clientId).is("error", null);
  const exists = (m: string, source: string) => (have ?? []).some((r) => (r.month as string).startsWith(m) && r.source === source);
  for (let k = 1; k <= 5; k++) {
    const m = shiftMonth(month, -k);
    const r = monthRange(m);
    if (gsc && !exists(m, "gsc")) jobs.push(saveFor(m, "gsc", () => searchConsoleMonth(gsc, r.start, r.end), false));
    if (k === 1 && gsc && !exists(m, "gsc_ai")) jobs.push(saveFor(m, "gsc_ai", () => searchConsoleAiMonth(gsc, r.start, r.end), false));
    if (k === 1 && ga4 && !exists(m, "ga4")) jobs.push(saveFor(m, "ga4", () => analyticsMonth(ga4, r.start, r.end, eventMap), false));
  }

  await Promise.all(jobs);
  return { month, start, end, partial, results };
}

function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** All active SEO & GEO clients that have report settings. */
export async function pullAllClients(month: string) {
  const { data } = await supabaseAdmin
    .from("seo_report_settings")
    .select("client_id, client:social_projects!inner(status, service)")
    .eq("client.service", "seo")
    .eq("client.status", "active");
  const out: Record<string, unknown> = {};
  for (const row of data ?? []) out[row.client_id as string] = await pullClientMonth(row.client_id as string, month);
  return out;
}
