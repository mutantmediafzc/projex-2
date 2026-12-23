import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { dealStageLabel } from "@/lib/dealStages";
import { parsePhone } from "@/lib/phone";

/**
 * Server-only: tells the Make scenario "Cream to Meta CAPI - Lead quality" that a Mutant Leads deal changed stage.
 * The payload keeps the shape Brevo used to send (attributes / params), so the scenario's filters and Meta
 * requests work unchanged. Deals that came from Brevo keep their Brevo deal and contact ids, so Meta and
 * Make's "already sent" store see the same lead.
 */

const PIPELINE = "mutant leads";

type Answer = { id?: string; question?: string; answer?: unknown };

function answerOf(questionnaire: unknown, ...ids: string[]) {
  if (!Array.isArray(questionnaire)) return "";
  for (const id of ids) {
    const item = (questionnaire as Answer[]).find((entry) => entry?.id === id);
    if (typeof item?.answer === "string" && item.answer.trim()) return item.answer.trim();
  }
  return "";
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export async function sendDealStageToMeta(dealId: string) {
  const { data: setting } = await supabaseAdmin.from("integration_settings").select("value").eq("key", "meta_capi_webhook_url").maybeSingle();
  const url = setting?.value?.trim();
  if (!url) return { sent: false, reason: "No Meta webhook set up." };

  const { data: deal } = await supabaseAdmin
    .from("campaign_form_submissions")
    .select("id, form_slug, email, questionnaire, metadata, lead_name, lead_status, lost_reason, pipeline, contact_id, brevo_deal_id")
    .eq("id", dealId)
    .maybeSingle();
  if (!deal) return { sent: false, reason: "Deal not found." };
  if ((deal.pipeline || "Mutant Leads").trim().toLowerCase() !== PIPELINE) return { sent: false, reason: "Not a Mutant Leads deal." };

  const { data: contact } = deal.contact_id
    ? await supabaseAdmin.from("contacts").select("first_name, last_name, email, mobile, country, brevo_contact_id").eq("id", deal.contact_id).maybeSingle()
    : { data: null };

  const meta = (deal.metadata && typeof deal.metadata === "object" ? deal.metadata : {}) as Record<string, unknown>;
  const email = (text(contact?.email) || text(deal.email)).toLowerCase();
  const rawMobile =
    text(contact?.mobile) ||
    [answerOf(deal.questionnaire, "phoneCountryCode"), answerOf(deal.questionnaire, "mobile", "phone")].filter(Boolean).join(" ");
  const mobile = parsePhone(rawMobile, contact?.country ?? "United Arab Emirates");
  const fullName = answerOf(deal.questionnaire, "fullName");

  const payload = {
    appName: "cream",
    email,
    contact_id: meta.brevo_contact_id ?? contact?.brevo_contact_id ?? deal.contact_id ?? deal.id,
    attributes: {
      FIRSTNAME: text(contact?.first_name) || answerOf(deal.questionnaire, "firstName") || fullName.split(" ")[0] || "",
      LASTNAME: text(contact?.last_name) || answerOf(deal.questionnaire, "lastName") || fullName.split(" ").slice(1).join(" "),
      MOBILE: mobile?.e164 ?? "",
      SMS: mobile ? mobile.e164.replace(/^\+/, "") : "",
      FBCLID: text(meta.fbclid),
      FBC: text(meta.fbc),
      FBP: text(meta.fbp),
      CLIENT_IP_ADDRESS: text(meta.client_ip_address),
      CLIENT_USER_AGENT: text(meta.client_user_agent),
      LANDING_PAGE: text(meta.landing_page),
      UTM_SOURCE: text(meta.utm_source),
      UTM_MEDIUM: text(meta.utm_medium),
      UTM_CAMPAIGN: text(meta.utm_campaign),
      UTM_CONTENT: text(meta.utm_content),
      UTM_TERM: text(meta.utm_term),
    },
    params: {
      deal_id: deal.brevo_deal_id ?? deal.id,
      deal_name: text(deal.lead_name) || deal.form_slug.toUpperCase(),
      pipeline_name: "Mutant Leads",
      stage_name: dealStageLabel(deal.lead_status),
      lost_reason: deal.lead_status === "lost" ? text(deal.lost_reason) : "",
    },
  };

  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), cache: "no-store" });
    return { sent: response.ok, reason: response.ok ? null : `Make returned ${response.status}` };
  } catch (error) {
    console.error("Unable to send deal stage to Meta webhook", error);
    return { sent: false, reason: "Request failed." };
  }
}
