"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { formatMoney } from "@/lib/money";
import { INVOICE_SERVICES, REVENUE_TEAMS, serviceLabel, serviceTeam, type RevenueTeam } from "@/lib/invoiceServices";

/**
 * Finance > Revenue Tracker (replaces the Revenue Breakdown sheet). Super Admins only, as it holds salaries.
 * Revenue comes from Cream invoices: each line item's service decides the team, amounts are before VAT,
 * and an invoice counts in the month of its invoice date. Costs and the month's target are entered here.
 */

type CostKind = "team_cost" | "external_cost";
type CostLine = { key: string; team: RevenueTeam; kind: CostKind; label: string; amount: number };
type MonthRow = { id: string; month: string; target: number };
type StoredLine = { id: string; month_id: string; team: RevenueTeam; kind: CostKind; label: string; amount: number; sort_order: number };
type InvoiceRow = { id: string; invoice_number: string; client_name: string; issue_date: string | null; subtotal: number; discount_amount: number | null; status: string };
type ItemRow = { id: string; invoice_id: string; description: string | null; amount: number; service: string | null };
type RevenueItem = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  client: string;
  month: string;
  description: string;
  service: string | null;
  team: RevenueTeam | null;
  amount: number;
  newBusiness: boolean;
};

const COST_KINDS: { key: CostKind; label: string; hint: string; placeholder: string }[] = [
  { key: "team_cost", label: "Team cost", hint: "Salaries and salary shares", placeholder: "e.g. Corinne" },
  { key: "external_cost", label: "External cost", hint: "Rent, tools, ads, one-offs", placeholder: "e.g. Office rent" },
];

const money = (value: number) => formatMoney(value, "AED", "auto");
const monthKey = (value: string) => `${value.slice(0, 7)}-01`;
const monthLabel = (month: string) => new Date(`${month.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const shiftMonth = (month: string, by: number) => {
  const [year, m] = month.slice(0, 7).split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
};
const currentMonth = () => `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit" }).format(new Date())}-01`;
const clientKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
let keySeed = 0;
const newKey = () => `l${Date.now().toString(36)}${(keySeed++).toString(36)}`;

/** Reads a whole table past Supabase's 1,000-row page size. */
async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

async function fetchAll() {
  const [months, lines, invoices, deletions, items] = await Promise.all([
    readAll<MonthRow>((from, to) => supabaseClient.from("revenue_months").select("id, month, target").order("month").range(from, to)),
    readAll<StoredLine>((from, to) => supabaseClient.from("revenue_lines").select("id, month_id, team, kind, label, amount, sort_order").order("sort_order").range(from, to)),
    readAll<InvoiceRow>((from, to) =>
      supabaseClient.from("invoices").select("id, invoice_number, client_name, issue_date, subtotal, discount_amount, status").eq("invoice_type", "invoice").not("status", "in", "(cancelled,draft)").order("issue_date").range(from, to),
    ),
    readAll<{ invoice_id: string }>((from, to) => supabaseClient.from("invoice_deletions").select("invoice_id").range(from, to)),
    readAll<ItemRow>((from, to) => supabaseClient.from("invoice_items").select("id, invoice_id, description, amount, service").order("id").range(from, to)),
  ]);

  // Revenue lines: each invoice item before VAT, less its share of any discount.
  const deleted = new Set(deletions.map((row) => row.invoice_id));
  const live = invoices.filter((invoice) => invoice.issue_date && !deleted.has(invoice.id));
  const firstMonth = new Map<string, string>();
  live.forEach((invoice) => {
    const key = clientKey(invoice.client_name || "");
    const month = monthKey(invoice.issue_date!);
    if (!firstMonth.has(key) || month < firstMonth.get(key)!) firstMonth.set(key, month);
  });
  const byId = new Map(live.map((invoice) => [invoice.id, invoice]));
  const revenue: RevenueItem[] = [];
  items.forEach((item) => {
    const invoice = byId.get(item.invoice_id);
    const amount = Number(item.amount) || 0;
    if (!invoice || !amount) return;
    const subtotal = Number(invoice.subtotal) || 0;
    const ratio = subtotal > 0 ? Math.max(0, subtotal - (Number(invoice.discount_amount) || 0)) / subtotal : 1;
    const month = monthKey(invoice.issue_date!);
    revenue.push({
      id: item.id,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      client: invoice.client_name,
      month,
      description: (item.description || "").split("\n")[0].trim(),
      service: item.service,
      team: serviceTeam(item.service),
      amount: Math.round(amount * ratio * 100) / 100,
      newBusiness: firstMonth.get(clientKey(invoice.client_name || "")) === month,
    });
  });

  return {
    months: months.map((row) => ({ ...row, month: monthKey(row.month), target: Number(row.target) || 0 })),
    lines: lines.map((line) => ({ ...line, amount: Number(line.amount) || 0 })),
    revenue,
  };
}

function summarise(costs: CostLine[], revenue: RevenueItem[], target: number) {
  const cost = (team: RevenueTeam | null, kind: CostKind | null) =>
    costs.filter((line) => (team === null || line.team === team) && (kind === null || line.kind === kind)).reduce((total, line) => total + (Number(line.amount) || 0), 0);
  const income = (team: RevenueTeam | null, isNew: boolean | null) =>
    revenue.filter((item) => item.team && (team === null || item.team === team) && (isNew === null || item.newBusiness === isNew)).reduce((total, item) => total + item.amount, 0);
  const totalCost = cost(null, null);
  const build = (team: RevenueTeam | null, teamTarget: number) => {
    const teamCost = cost(team, "team_cost");
    const externalCost = cost(team, "external_cost");
    const totalRevenue = income(team, null);
    return {
      teamCost,
      externalCost,
      cost: teamCost + externalCost,
      revenue: income(team, false),
      newBusiness: income(team, true),
      income: totalRevenue,
      profit: totalRevenue - (teamCost + externalCost),
      share: team === null ? (totalCost > 0 ? 1 : 0) : totalCost > 0 ? (teamCost + externalCost) / totalCost : 0,
      salesTarget: teamTarget,
      toGo: teamTarget - totalRevenue,
    };
  };
  // Each team's slice of the month's target follows its share of the costs (as in the sheet).
  const teams = REVENUE_TEAMS.map((team) => {
    const share = totalCost > 0 ? cost(team.key, null) / totalCost : 0;
    return { ...team, ...build(team.key, target * share) };
  });
  return { teams, total: build(null, target), unassigned: revenue.filter((item) => !item.team) };
}

const field = "h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";

export default function RevenueTracker() {
  const { isSuperAdmin, loading: roleLoading, userId } = useUserRole();
  const [months, setMonths] = useState<MonthRow[]>([]);
  const [allLines, setAllLines] = useState<StoredLine[]>([]);
  const [revenue, setRevenue] = useState<RevenueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(currentMonth);
  const [draft, setDraft] = useState<{ month: string; target: number; lines: CostLine[] } | null>(null);
  const [team, setTeam] = useState<RevenueTeam>("integrated");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  function apply(result: Awaited<ReturnType<typeof fetchAll>>) {
    setMonths(result.months);
    setAllLines(result.lines);
    setRevenue(result.revenue);
  }

  useEffect(() => {
    if (!isSuperAdmin) return;
    let alive = true;
    void (async () => {
      try {
        const result = await fetchAll();
        if (!alive) return;
        setMonths(result.months);
        setAllLines(result.lines);
        setRevenue(result.revenue);
      } catch (loadError) {
        if (alive) setError(loadError instanceof Error ? `Couldn't load: ${loadError.message}` : "Couldn't load.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [isSuperAdmin]);

  const savedMonth = months.find((row) => row.month === month) ?? null;
  const savedLines = useMemo<CostLine[]>(
    () => (savedMonth ? allLines.filter((line) => line.month_id === savedMonth.id).map((line) => ({ key: line.id, team: line.team, kind: line.kind, label: line.label, amount: line.amount })) : []),
    [allLines, savedMonth],
  );
  const editing = draft && draft.month === month ? draft : null;
  const lines = editing ? editing.lines : savedLines;
  const target = editing ? editing.target : savedMonth?.target ?? 0;
  const dirty = Boolean(editing);
  const monthRevenue = useMemo(() => revenue.filter((item) => item.month === month), [revenue, month]);
  const summary = useMemo(() => summarise(lines, monthRevenue, target), [lines, monthRevenue, target]);
  const previousMonth = useMemo(() => [...months].reverse().find((row) => row.month < month) ?? null, [months, month]);

  function startDraft(next: Partial<{ target: number; lines: CostLine[] }>) {
    setSavedAt(null);
    setDraft({ month, target: next.target ?? target, lines: next.lines ?? lines });
  }
  const updateLine = (key: string, change: Partial<CostLine>) => startDraft({ lines: lines.map((line) => (line.key === key ? { ...line, ...change } : line)) });
  const addLine = (kind: CostKind) => startDraft({ lines: [...lines, { key: newKey(), team, kind, label: "", amount: 0 }] });
  const removeLine = (key: string) => startDraft({ lines: lines.filter((line) => line.key !== key) });
  function copyFrom(source: MonthRow) {
    startDraft({
      target: source.target,
      lines: allLines.filter((line) => line.month_id === source.id).map((line) => ({ key: newKey(), team: line.team, kind: line.kind, label: line.label, amount: line.amount })),
    });
  }
  function goTo(next: string) {
    if (dirty && !window.confirm("You have unsaved changes for this month. Discard them?")) return;
    setDraft(null);
    setSavedAt(null);
    setMonth(next);
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const { data: monthRow, error: monthError } = await supabaseClient
        .from("revenue_months")
        .upsert({ month, target: editing.target || 0, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "month" })
        .select("id")
        .single();
      if (monthError || !monthRow) throw monthError ?? new Error("Couldn't save the month.");
      const oldIds = allLines.filter((line) => line.month_id === monthRow.id).map((line) => line.id);
      const rows = editing.lines
        .filter((line) => line.label.trim() || Number(line.amount))
        .map((line, index) => ({ month_id: monthRow.id, team: line.team, kind: line.kind, label: line.label.trim(), amount: Number(line.amount) || 0, sort_order: index + 1 }));
      // Add the new lines first, then remove the old ones, so a failed save never leaves the month empty.
      if (rows.length) {
        const { error: insertError } = await supabaseClient.from("revenue_lines").insert(rows);
        if (insertError) throw insertError;
      }
      if (oldIds.length) {
        const { error: deleteError } = await supabaseClient.from("revenue_lines").delete().in("id", oldIds);
        if (deleteError) throw deleteError;
      }
      apply(await fetchAll());
      setDraft(null);
      setSavedAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
    } catch (saveError) {
      setError(saveError instanceof Error ? `Couldn't save: ${saveError.message}` : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function setService(item: RevenueItem, service: string) {
    if (!service) return;
    setError(null);
    const { error: updateError } = await supabaseClient.from("invoice_items").update({ service }).eq("id", item.id);
    if (updateError) {
      setError(`Couldn't set the service: ${updateError.message}`);
      return;
    }
    setRevenue((current) => current.map((row) => (row.id === item.id ? { ...row, service, team: serviceTeam(service) } : row)));
  }

  const trend = useMemo(() => {
    const keys = new Set(months.map((row) => row.month));
    const earliest = months[0]?.month ?? shiftMonth(currentMonth(), -5);
    revenue.forEach((item) => {
      if (item.month >= earliest && item.month <= currentMonth()) keys.add(item.month);
    });
    return [...keys].sort().reverse().map((key) => {
      const row = months.find((item) => item.month === key);
      const costLines = row ? allLines.filter((line) => line.month_id === row.id).map((line) => ({ key: line.id, team: line.team, kind: line.kind, label: line.label, amount: line.amount })) : [];
      return { month: key, target: row?.target ?? 0, ...summarise(costLines, revenue.filter((item) => item.month === key), row?.target ?? 0).total };
    });
  }, [months, allLines, revenue]);

  if (roleLoading) return <div className="h-40 animate-pulse rounded-2xl bg-white" />;
  if (!isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <p className="font-semibold text-slate-900">Super Admins only</p>
        <p className="mt-1 text-sm text-slate-500">The Revenue Tracker includes salaries, so only Super Admins can open it.</p>
      </div>
    );
  }

  const teamSummary = summary.teams.find((item) => item.key === team)!;
  const teamRevenue = monthRevenue.filter((item) => item.team === team);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Revenue Tracker</h1>
          <p className="mt-1 text-sm text-slate-500">Revenue from invoices, costs and targets by team, month by month</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full border border-slate-300 bg-white">
            <button type="button" onClick={() => goTo(shiftMonth(month, -1))} aria-label="Previous month" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-50">‹</button>
            <span className="min-w-[9.5rem] text-center text-sm font-semibold text-slate-900">{monthLabel(month)}</span>
            <button type="button" onClick={() => goTo(shiftMonth(month, 1))} aria-label="Next month" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-50">›</button>
          </div>
          {dirty && (
            <button type="button" onClick={() => { setDraft(null); setError(null); }} disabled={saving} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              Discard
            </button>
          )}
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40">
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {savedAt && !dirty && <p className="text-xs text-slate-500">Saved at {savedAt}.</p>}

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-white" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Revenue" value={money(summary.total.income)} sub={`${money(summary.total.revenue)} existing · ${money(summary.total.newBusiness)} new, before VAT`} />
            <StatCard label="Costs" value={money(summary.total.cost)} sub={`${money(summary.total.teamCost)} team · ${money(summary.total.externalCost)} external`} />
            <StatCard
              label="Profit"
              value={money(summary.total.profit)}
              sub={summary.total.income > 0 ? `${Math.round((summary.total.profit / summary.total.income) * 100)}% margin` : "No revenue yet"}
              tone={summary.total.profit < 0 ? "bad" : "good"}
            />
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Month&apos;s target</p>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-2xl font-semibold text-slate-900">⃃</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={target ? target.toLocaleString("en-US", { maximumFractionDigits: 2 }) : ""}
                  onChange={(e) => startDraft({ target: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })}
                  placeholder="0"
                  aria-label="Month's target"
                  className="h-10 w-full rounded-lg border border-transparent bg-transparent px-1 text-2xl font-semibold text-slate-900 hover:border-slate-200 focus:border-brand-olive focus:outline-none"
                />
              </div>
              <p className={`mt-1 text-xs ${summary.total.toGo > 0 ? "text-slate-500" : "text-brand-olive"}`}>
                {target <= 0 ? "Set a target" : summary.total.toGo > 0 ? `${money(summary.total.toGo)} to go` : `Reached, ${money(-summary.total.toGo)} over`}
              </p>
              {target > 0 && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-olive" style={{ width: `${Math.min(100, (summary.total.income / target) * 100)}%` }} />
                </div>
              )}
            </div>
          </div>

          {summary.unassigned.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
              <h2 className="text-sm font-semibold text-slate-900">Needs a service ({summary.unassigned.length})</h2>
              <p className="mt-0.5 text-xs text-slate-600">These invoice lines aren&apos;t counted in any team yet. Pick the service and they move to the right team.</p>
              <div className="mt-3 divide-y divide-amber-100">
                {summary.unassigned.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{item.client}</p>
                      <p className="truncate text-xs text-slate-500">
                        <Link href={`/financials/invoices?invoice=${item.invoiceId}`} className="hover:underline">{item.invoiceNumber}</Link> · {item.description || "No description"}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-slate-900">{money(item.amount)}</span>
                    <InvoiceActions invoiceId={item.invoiceId} invoiceNumber={item.invoiceNumber} />
                    <select defaultValue="" onChange={(e) => void setService(item, e.target.value)} aria-label={`Service for ${item.invoiceNumber}`} className="h-9 rounded-lg border border-amber-300 bg-white px-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none">
                      <option value="">Choose a service</option>
                      {INVOICE_SERVICES.map((service) => <option key={service.key} value={service.key}>{service.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">By team</th>
                  {summary.teams.map((item) => <th key={item.key} className="px-4 py-3 text-right">{item.label}</th>)}
                  <th className="px-5 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {([
                  ["Team cost", "teamCost"],
                  ["External cost", "externalCost"],
                  ["Total cost", "cost", "strong"],
                  ["Share of cost", "share", "percent"],
                  ["Revenue", "revenue"],
                  ["New business", "newBusiness"],
                  ["Total revenue", "income", "strong"],
                  ["Profit", "profit", "signed"],
                  ["Sales target", "salesTarget"],
                  ["To go", "toGo", "togo"],
                ] as const).map(([label, key, style]) => (
                  <tr key={key} className={style === "strong" ? "bg-slate-50/60 font-semibold" : ""}>
                    <td className="px-5 py-2.5 text-slate-700">{label}</td>
                    {[...summary.teams, { key: "total", ...summary.total }].map((item) => {
                      const value = item[key];
                      const text = style === "percent" ? `${Math.round(value * 100)}%` : style === "togo" && value <= 0 ? `Reached (${money(-value)} over)` : money(value);
                      const colour = style === "signed" ? (value < 0 ? "text-rose-600" : "text-brand-olive") : style === "togo" && value <= 0 ? "text-brand-olive" : "text-slate-900";
                      return <td key={item.key} className={`py-2.5 text-right tabular-nums ${colour} ${item.key === "total" ? "px-5 font-semibold" : "px-4"}`}>{text}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {REVENUE_TEAMS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTeam(item.key)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${team === item.key ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                {teamSummary.label}: {money(teamSummary.income)} revenue, {money(teamSummary.cost)} cost,{" "}
                <span className={teamSummary.profit < 0 ? "text-rose-600" : "text-brand-olive"}>{money(teamSummary.profit)} profit</span>
              </p>
            </div>

            {lines.length === 0 && !dirty && previousMonth && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-4">
                <p className="text-sm text-slate-600">No costs entered for {monthLabel(month)} yet.</p>
                <button type="button" onClick={() => copyFrom(previousMonth)} className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
                  Copy costs and target from {monthLabel(previousMonth.month)}
                </button>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              {COST_KINDS.map((kind) => {
                const kindLines = lines.filter((line) => line.team === team && line.kind === kind.key);
                const subtotal = kindLines.reduce((total, line) => total + (Number(line.amount) || 0), 0);
                return (
                  <div key={kind.key} className="rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="mb-3 flex items-baseline justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">{kind.label}</h2>
                        <p className="text-xs text-slate-500">{kind.hint}</p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-slate-900">{money(subtotal)}</span>
                    </div>
                    <div className="space-y-2">
                      {kindLines.map((line) => (
                        <div key={line.key} className="flex items-center gap-2">
                          <input value={line.label} onChange={(e) => updateLine(line.key, { label: e.target.value })} placeholder={kind.placeholder} aria-label="Description" className={`${field} min-w-0 flex-1`} />
                          <input
                            type="number"
                            step="0.01"
                            value={line.amount === 0 ? "" : line.amount}
                            onChange={(e) => updateLine(line.key, { amount: Number(e.target.value) || 0 })}
                            placeholder="0"
                            aria-label="Amount"
                            className={`${field} w-32 shrink-0 text-right tabular-nums`}
                          />
                          <button type="button" onClick={() => removeLine(line.key)} aria-label={`Remove ${line.label || "line"}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rose-200 text-rose-600 hover:bg-rose-50">×</button>
                        </div>
                      ))}
                      {kindLines.length === 0 && <p className="text-xs text-slate-400">Nothing yet.</p>}
                    </div>
                    <button type="button" onClick={() => addLine(kind.key)} className="mt-3 text-sm font-semibold text-brand-olive hover:underline">+ Add line</button>
                  </div>
                );
              })}

              {([false, true] as const).map((isNew) => {
                const rows = teamRevenue.filter((item) => item.newBusiness === isNew);
                const subtotal = rows.reduce((total, item) => total + item.amount, 0);
                return (
                  <div key={String(isNew)} className="rounded-2xl border border-slate-200 bg-white p-5">
                    <div className="mb-3 flex items-baseline justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">{isNew ? "New business" : "Revenue"}</h2>
                        <p className="text-xs text-slate-500">{isNew ? "Clients invoiced for the first time this month" : "From invoices dated this month, before VAT"}</p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-brand-olive">{money(subtotal)}</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {rows.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-slate-900">{item.client}</p>
                            <p className="truncate text-xs text-slate-500">
                              <Link href={`/financials/invoices?invoice=${item.invoiceId}`} className="hover:underline">{item.invoiceNumber}</Link> · {serviceLabel(item.service)}
                            </p>
                          </div>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{money(item.amount)}</span>
                          <InvoiceActions invoiceId={item.invoiceId} invoiceNumber={item.invoiceNumber} />
                        </div>
                      ))}
                      {rows.length === 0 && <p className="py-1 text-xs text-slate-400">No invoices yet.</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {trend.length > 0 && (
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-900">Month by month</h2>
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <th className="px-5 py-2.5">Month</th>
                <th className="px-4 py-2.5 text-right">Revenue</th>
                <th className="px-4 py-2.5 text-right">Costs</th>
                <th className="px-4 py-2.5 text-right">Profit</th>
                <th className="px-4 py-2.5 text-right">Target</th>
                <th className="px-5 py-2.5 text-right">Of target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trend.map((row) => (
                <tr key={row.month} onClick={() => goTo(row.month)} className={`cursor-pointer hover:bg-brand-cream/50 ${row.month === month ? "bg-brand-olive-tint/40" : ""}`}>
                  <td className="px-5 py-2.5 font-medium text-slate-900">{monthLabel(row.month)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(row.income)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{row.cost ? money(row.cost) : "-"}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums ${row.profit < 0 ? "text-rose-600" : "text-brand-olive"}`}>{row.cost ? money(row.profit) : "-"}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{row.target ? money(row.target) : "-"}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{row.target ? `${Math.round((row.income / row.target) * 100)}%` : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

/** View (preview) or edit an invoice on the Invoices page; it opens straight into that invoice. */
function InvoiceActions({ invoiceId, invoiceNumber }: { invoiceId: string; invoiceNumber: string }) {
  const button = "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:border-brand-olive hover:text-brand-olive";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <Link href={`/financials/invoices?invoice=${invoiceId}`} title={`View ${invoiceNumber}`} aria-label={`View ${invoiceNumber}`} className={button}>
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
      </Link>
      <Link href={`/financials/invoices?edit=${invoiceId}&from=revenue`} title={`Edit ${invoiceNumber}`} aria-label={`Edit ${invoiceNumber}`} className={button}>
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
      </Link>
    </span>
  );
}

function StatCard({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 whitespace-nowrap font-semibold tabular-nums ${value.length > 12 ? "text-xl" : "text-2xl"} ${tone === "bad" ? "text-rose-600" : tone === "good" ? "text-brand-olive" : "text-slate-900"}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-500">{sub}</p>
    </div>
  );
}
