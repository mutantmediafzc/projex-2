import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const CLOSED = ["won", "lost"];
/** How much of a deal's amount counts towards the pipeline at each stage; every other stage counts nothing. */
const WEIGHT: Record<string, number> = { for_invoicing: 1, sign_off: 1, proposal_sent: 0.5 };
const weight = (deal: { lead_status: string | null }) => WEIGHT[deal.lead_status ?? ""] ?? 0;

type Deal = { id: string; lead_status: string | null; amount: number | null; lead_status_updated_at: string | null; created_at: string; assigned_user_id: string | null };

const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/**
 * GET ?month=YYYY-MM: the sales pipeline for the Revenue Tracker (Owners only).
 * - open: the weighted pipeline (For invoicing and Sign off at 100%, Proposal sent at 50%, other stages 0), and
 *   each of those stages; wonThisMonth: deals won in the chosen month.
 * - months: the twelve months ending with the chosen one, each with the value and number of deals won and created.
 * - people: for the chosen month, each salesperson's won deals, plus their open pipeline.
 * A deal's win date is when it was last moved to Won (status history), else when its stage last changed.
 */
export async function GET(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !auth.user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: me } = await supabaseAdmin.from("users").select("role").eq("id", auth.user.id).maybeSingle();
  // Revenue Tracker: Admins, Super Admins and Owners.
  if (!["owner", "super_admin", "admin"].includes(String(me?.role))) return NextResponse.json({ error: "Admins only." }, { status: 403 });

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit" }).format(new Date());
  const asked = request.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : today;

  const deals: Deal[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from("campaign_form_submissions")
      .select("id, lead_status, amount, lead_status_updated_at, created_at, assigned_user_id")
      .order("created_at")
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    deals.push(...((data ?? []) as Deal[]));
    if (!data || data.length < 1000) break;
  }
  const wonIds = deals.filter((deal) => deal.lead_status === "won").map((deal) => deal.id);
  const wonAt = new Map<string, string>();
  for (let i = 0; i < wonIds.length; i += 300) {
    const { data } = await supabaseAdmin
      .from("campaign_lead_status_history")
      .select("submission_id, changed_at")
      .eq("to_status", "won")
      .in("submission_id", wonIds.slice(i, i + 300));
    for (const row of (data ?? []) as { submission_id: string; changed_at: string }[]) {
      if (!wonAt.has(row.submission_id) || row.changed_at > wonAt.get(row.submission_id)!) wonAt.set(row.submission_id, row.changed_at);
    }
  }
  const dubaiMonth = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit" }).format(new Date(iso)) : "");
  const wonMonth = (deal: Deal) => dubaiMonth(wonAt.get(deal.id) ?? deal.lead_status_updated_at);
  const amount = (deal: Deal) => Number(deal.amount) || 0;

  const sum = (list: Deal[]) => ({ amount: list.reduce((total, deal) => total + amount(deal), 0), count: list.length, noAmount: list.filter((deal) => !amount(deal)).length });
  /** The pipeline value: each deal's amount times its stage's weight; only weighted deals are counted. */
  const weighted = (list: Deal[]) => {
    const counted = list.filter((deal) => weight(deal) > 0);
    return { amount: counted.reduce((total, deal) => total + amount(deal) * weight(deal), 0), count: counted.length, noAmount: counted.filter((deal) => !amount(deal)).length };
  };
  const open = deals.filter((deal) => !CLOSED.includes(deal.lead_status ?? ""));
  const won = deals.filter((deal) => deal.lead_status === "won");
  const wonIn = (key: string) => won.filter((deal) => wonMonth(deal) === key);

  const months = Array.from({ length: 12 }, (_, i) => shift(month, i - 11)).map((key) => {
    const w = wonIn(key);
    const created = deals.filter((deal) => dubaiMonth(deal.created_at) === key);
    return { month: key, won: w.reduce((t, d) => t + amount(d), 0), wonCount: w.length, created: created.length, createdValue: created.reduce((t, d) => t + amount(d), 0) };
  });

  const ids = [...new Set(deals.map((deal) => deal.assigned_user_id).filter((id): id is string => Boolean(id)))];
  const { data: users } = ids.length ? await supabaseAdmin.from("users").select("id, full_name, email, avatar_url").in("id", ids) : { data: [] };
  const people = ids
    .map((id) => {
      const user = (users ?? []).find((row) => row.id === id) as { full_name: string | null; email: string | null; avatar_url: string | null } | undefined;
      const mine = (list: Deal[]) => list.filter((deal) => deal.assigned_user_id === id);
      const wonNow = sum(mine(wonIn(month)));
      const wonBefore = sum(mine(wonIn(shift(month, -1))));
      const wonYear = sum(mine(won.filter((deal) => months.some((row) => row.month === wonMonth(deal)))));
      return {
        id,
        name: user?.full_name || user?.email || "Unknown",
        avatar: user?.avatar_url ?? null,
        won: wonNow.amount,
        wonCount: wonNow.count,
        wonLastMonth: wonBefore.amount,
        won12: wonYear.amount,
        wonCount12: wonYear.count,
        open: weighted(mine(open)).amount,
        openCount: weighted(mine(open)).count,
        created: mine(deals.filter((deal) => dubaiMonth(deal.created_at) === month)).length,
      };
    })
    .filter((person) => person.won || person.won12 || person.open || person.created)
    .sort((a, b) => b.won12 - a.won12 || b.won - a.won || b.open - a.open);
  const unassignedWon = sum(wonIn(month).filter((deal) => !deal.assigned_user_id));

  return NextResponse.json({
    month,
    openDeals: open.length,
    open: weighted(open),
    proposal: weighted(open.filter((deal) => deal.lead_status === "proposal_sent")),
    signOff: weighted(open.filter((deal) => deal.lead_status === "sign_off")),
    invoicing: weighted(open.filter((deal) => deal.lead_status === "for_invoicing")),
    wonThisMonth: sum(wonIn(month)),
    months,
    people,
    unassignedWon,
  });
}
