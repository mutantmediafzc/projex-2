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
  if (!settings) throw new Error("Add this client's Search Console and GA4 details in Report settings first.");
  const { start, end, partial } = monthRange(month);
  const results: Record<string, "ok" | string> = {};

  async function save(source: string, run: () => Promise<unknown>) {
    try {
      const data = await run();
      await supabaseAdmin.from("seo_monthly_data").upsert(
        { client_id: clientId, month: `${month}-01`, source, data: { ...(data as object), partial }, error: null, fetched_at: new Date().toISOString() },
        { onConflict: "client_id,month,source" },
      );
      results[source] = "ok";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await supabaseAdmin.from("seo_monthly_data").upsert(
        { client_id: clientId, month: `${month}-01`, source, error: message, fetched_at: new Date().toISOString() },
        { onConflict: "client_id,month,source" },
      );
      results[source] = message;
    }
  }

  if (settings.gsc_property) {
    await save("gsc", () => searchConsoleMonth(settings.gsc_property as string, start, end));
    await save("gsc_ai", () => searchConsoleAiMonth(settings.gsc_property as string, start, end));
  } else {
    results.gsc = "No Search Console property set";
  }
  if (settings.ga4_property_id) {
    await save("ga4", () => analyticsMonth(String(settings.ga4_property_id), start, end, (settings.ga4_event_map as Record<string, string[]>) ?? {}));
  } else {
    results.ga4 = "No GA4 property set";
  }
  if (settings.website) {
    await save("crawl", () => crawlSite(settings.website as string));
  } else {
    results.crawl = "No website set";
  }
  if (settings.website) {
    const domains = [settings.website as string, ...(((settings.competitors as string[]) ?? []))];
    await save("authority", async () => ({ domains: await openPageRank(domains) }));
  }
  const prompts = (settings.ai_prompts as string[]) ?? [];
  if (prompts.length && settings.website) {
    const { data: client } = await supabaseAdmin.from("social_projects").select("name, company:companies(name)").eq("id", clientId).maybeSingle();
    const company = (Array.isArray(client?.company) ? client?.company[0] : client?.company) as { name?: string } | null;
    await save("ai_answers", () =>
      aiAnswerCheck({ clientName: company?.name || (client?.name as string) || "", website: settings.website as string, prompts, competitors: (settings.competitors as string[]) ?? [] }),
    );
  }
  return { month, start, end, partial, results };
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
