import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findPortal } from "@/lib/portal";

export const dynamic = "force-dynamic";

export type EmailMetrics = Partial<Record<"emails_sent" | "open_rate" | "click_rate" | "whatsapp_sent" | "whatsapp_read_rate" | "replies" | "leads" | "unsubscribes", number | null>>;
export type EmailReportItem = { month: string; metrics: EmailMetrics; notes: string | null; reportUrl: string | null; campaigns: { title: string | null; date: string | null; channel: string }[] };
export type EmailPlanItem = {
  period: string;
  title: string | null;
  deliverables: { email: number | null; whatsapp: number | null };
  goals: { listSize: number | null; openRate: number | null; clickRate: number | null; leads: number | null };
  notes: string | null;
};

/**
 * Public: one Email & WhatsApp calendar's monthly reports (?view=reports) or its plans, the campaigns and goals
 * set per period (?view=strategy), for the client portal. Figures are the ones the team enters in Cream.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });
  const sp = request.nextUrl.searchParams;
  const { data: cal } = await supabaseAdmin.from("social_projects").select("id, service").eq("id", sp.get("calendar") ?? "").eq("company_id", company.id).maybeSingle();
  if (!cal || cal.service !== "email") return NextResponse.json({ error: "This calendar isn't available." }, { status: 404 });

  if (sp.get("view") === "strategy") {
    const { data } = await supabaseAdmin
      .from("social_kpis")
      .select("report_period, email_campaigns, whatsapp_campaigns, ewm_list_size_goal, ewm_open_rate_goal, ewm_ctr_goal, ewm_leads_goal, notes, strategy:social_strategy_links(title)")
      .eq("project_id", cal.id)
      .order("report_period", { ascending: false });
    const items: EmailPlanItem[] = ((data ?? []) as Record<string, unknown>[]).map((r) => {
      const s = (Array.isArray(r.strategy) ? r.strategy[0] : r.strategy) as { title?: string } | null;
      return {
        period: r.report_period as string,
        title: s?.title ?? null,
        deliverables: { email: (r.email_campaigns as number | null) ?? null, whatsapp: (r.whatsapp_campaigns as number | null) ?? null },
        goals: { listSize: (r.ewm_list_size_goal as number | null) ?? null, openRate: (r.ewm_open_rate_goal as number | null) ?? null, clickRate: (r.ewm_ctr_goal as number | null) ?? null, leads: (r.ewm_leads_goal as number | null) ?? null },
        notes: (r.notes as string | null) ?? null,
      };
    });
    return NextResponse.json({ items });
  }

  const [{ data: reports }, { data: campaigns }] = await Promise.all([
    supabaseAdmin.from("social_reports").select("report_month, kpi_data, notes").eq("project_id", cal.id).order("report_month", { ascending: false }),
    supabaseAdmin.from("email_campaigns").select("title, scheduled_date, campaign_type, status").eq("project_id", cal.id).eq("status", "live"),
  ]);
  const live = (campaigns ?? []) as { title: string | null; scheduled_date: string | null; campaign_type: string | null }[];
  const items: EmailReportItem[] = ((reports ?? []) as { report_month: string; kpi_data: (EmailMetrics & { report_url?: string | null }) | null; notes: string | null }[]).map((r) => {
    const month = r.report_month.slice(0, 7);
    const { report_url, ...metrics } = r.kpi_data ?? {};
    return {
      month,
      metrics,
      notes: r.notes,
      reportUrl: report_url ?? null,
      campaigns: live
        .filter((c) => c.scheduled_date?.startsWith(month))
        .sort((a, b) => (a.scheduled_date ?? "").localeCompare(b.scheduled_date ?? ""))
        .map((c) => ({ title: c.title, date: c.scheduled_date, channel: c.campaign_type === "whatsapp" ? "WhatsApp" : "Email" })),
    };
  });
  return NextResponse.json({ items });
}
