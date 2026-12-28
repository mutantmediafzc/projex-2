import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { metaFigures, metaTotals } from "@/lib/ads/meta";
import { googleFigures, googleTotals } from "@/lib/ads/google";
import { addTotals, emptyTotals, mergeDays, type AdLink, type LinkFigures, type Totals } from "@/lib/ads/types";

/** Server-only: a Cream campaign's figures from every linked Meta and Google Ads campaign. */

export async function campaignLinks(campaignId: string) {
  const { data, error } = await supabaseAdmin.from("marketing_campaigns").select("id, name, start_date, end_date, currency, platform_budgets, objective, ad_links").eq("id", campaignId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as { id: string; name: string; start_date: string | null; end_date: string | null; currency: string; platform_budgets: { platform: string; amount: number }[]; objective: string | null; ad_links: AdLink[] } | null;
}

export async function linkedFigures(links: AdLink[], from: string, to: string) {
  const results: LinkFigures[] = await Promise.all(
    links
      .filter((link) => link.campaigns.length)
      .map(async (link) => {
        try {
          const ids = link.campaigns.map((c) => c.id);
          const figures = link.platform === "meta" ? await metaFigures(link.account_id, ids, from, to) : await googleFigures(link.account_id, ids, from, to);
          return { link, figures, error: null };
        } catch (error) {
          return { link, figures: null, error: error instanceof Error ? error.message : "Couldn't read the figures." };
        }
      }),
  );
  const ok = results.filter((r) => r.figures);
  return {
    links: results,
    totals: ok.reduce((sum, r) => addTotals(sum, r.figures!.totals), emptyTotals()),
    days: mergeDays(ok.map((r) => r.figures!.days)),
    ads: ok.flatMap((r) => r.figures!.ads).sort((a, b) => b.spend - a.spend),
    adsets: ok.flatMap((r) => r.figures!.adsets ?? []).sort((a, b) => b.spend - a.spend),
  };
}

/** The linked campaigns' totals only (the campaign list's preview). Errors leave that link out. */
export async function linkedTotals(links: AdLink[], from: string, to: string) {
  const results = await Promise.all(
    links
      .filter((link) => link.campaigns.length)
      .map(async (link): Promise<Totals | null> => {
        const ids = link.campaigns.map((c) => c.id);
        try {
          return link.platform === "meta" ? await metaTotals(link.account_id, ids, from, to) : await googleTotals(link.account_id, ids, from, to);
        } catch {
          return null;
        }
      }),
  );
  const ok = results.filter((t): t is Totals => Boolean(t));
  return { totals: ok.reduce((sum, t) => addTotals(sum, t), emptyTotals()), complete: ok.length === results.length };
}
