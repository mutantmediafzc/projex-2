import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { getNotificationSetting, onlyActive } from "@/lib/notificationSettingsServer";

/** Server-only: deal notifications (Settings > Notification settings > Deals). */

type DealRow = {
  id: string;
  lead_name: string | null;
  email: string | null;
  form_slug: string | null;
  pipeline: string | null;
  amount: number | null;
  company_id: string | null;
  company: { name: string | null } | { name: string | null }[] | null;
};

async function loadDeal(dealId: string) {
  const { data } = await supabaseAdmin
    .from("campaign_form_submissions")
    .select("id, lead_name, email, form_slug, pipeline, amount, company_id, company:companies(name)")
    .eq("id", dealId)
    .maybeSingle();
  return (data as DealRow | null) ?? null;
}

async function recipients(key: string) {
  const setting = await getNotificationSetting(key);
  if (!setting.enabled) return [];
  return onlyActive(setting.user_ids);
}

function companyName(deal: DealRow) {
  const company = Array.isArray(deal.company) ? deal.company[0] : deal.company;
  return company?.name?.trim() || null;
}

function dealLabel(deal: DealRow) {
  return deal.lead_name?.trim() || companyName(deal) || deal.email || "A deal";
}

async function personName(userId: string | null | undefined) {
  if (!userId) return null;
  const { data } = await supabaseAdmin.from("users").select("full_name").eq("id", userId).maybeSingle();
  return (data?.full_name as string | null) ?? null;
}

/** "New deal": a form submission or a deal created in Cream. */
export async function notifyNewDeal(dealId: string, createdById?: string | null) {
  try {
    const deal = await loadDeal(dealId);
    if (!deal) return 0;
    const ids = await recipients("deal.new");
    const parts = [companyName(deal), deal.email].filter(Boolean).join(", ");
    return notifyUsers(ids, {
      name: "New deal",
      content: `${dealLabel(deal)}${parts && parts !== dealLabel(deal) ? ` (${parts})` : ""} came in to ${deal.pipeline || "Mutant Leads"}.`,
      source: "deal",
      link: `/lms/${deal.id}`,
      createdByName: await personName(createdById),
    }, { exclude: createdById });
  } catch (error) {
    console.error("[deal notifications] new deal:", error);
    return 0;
  }
}

/** "Deal won": with a button to the company page to create the SOW and MOA. */
export async function notifyDealWon(dealId: string, changedById?: string | null) {
  try {
    const deal = await loadDeal(dealId);
    if (!deal) return 0;
    const ids = await recipients("deal.won");
    const company = companyName(deal);
    const link = deal.company_id ? `/lms/${deal.id}?company=${deal.company_id}` : `/lms/${deal.id}`;
    return notifyUsers(ids, {
      name: "Deal won",
      content: `${dealLabel(deal)}${company && company !== dealLabel(deal) ? ` (${company})` : ""} was marked won. Create the SOW and MOA.`,
      source: "deal",
      link,
      createdByName: await personName(changedById),
      priority: "high",
    }, { exclude: changedById });
  } catch (error) {
    console.error("[deal notifications] deal won:", error);
    return 0;
  }
}
