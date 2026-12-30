import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** Stages that count as a proposal on the table. */
const PROPOSAL = ["commercial_proposal", "proposal_sent", "sign_off"];
const CLOSED = ["won", "lost"];

/**
 * GET: the sales pipeline in figures for the Revenue Tracker (Owners only): open deals and their value, the deals at
 * proposal stage, those ready to invoice, and deals won this month. Deals have no row access for the browser, so
 * the totals are worked out here.
 */
export async function GET(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !auth.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: me } = await supabaseAdmin.from("users").select("role").eq("id", auth.user.id).maybeSingle();
  if (me?.role !== "owner") return NextResponse.json({ error: "Owners only." }, { status: 403 });

  const rows: { lead_status: string | null; amount: number | null; lead_status_updated_at: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from("campaign_form_submissions")
      .select("lead_status, amount, lead_status_updated_at")
      .order("created_at")
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit" }).format(new Date());
  const sum = (list: typeof rows) => ({
    amount: list.reduce((total, row) => total + (Number(row.amount) || 0), 0),
    count: list.length,
    noAmount: list.filter((row) => !Number(row.amount)).length,
  });
  const open = rows.filter((row) => !CLOSED.includes(row.lead_status ?? ""));
  const wonThisMonth = rows.filter((row) => row.lead_status === "won" && (row.lead_status_updated_at ?? "").slice(0, 7) === month);
  return NextResponse.json({
    open: sum(open),
    proposal: sum(open.filter((row) => PROPOSAL.includes(row.lead_status ?? ""))),
    invoicing: sum(open.filter((row) => row.lead_status === "for_invoicing")),
    wonThisMonth: sum(wonThisMonth),
  });
}
