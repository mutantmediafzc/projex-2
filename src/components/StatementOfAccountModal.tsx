"use client";

import DateRangePicker from "@/components/DateRangePicker";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { supabaseClient } from "@/lib/supabaseClient";
import { formatMoney } from "@/lib/money";
import { dubaiDate } from "@/lib/dubaiDate";
import type { AccountCompanyForPDF } from "@/app/accounts/[id]/SOAPDF";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

const SOADownload = dynamic(() => import("@/app/accounts/[id]/SOAPDF").then((m) => m.AccountSOAPDFDownload), { ssr: false });
const SOAViewer = dynamic(() => import("@/app/accounts/[id]/SOAPDF").then((m) => m.SOAPDFViewer), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-olive-tint border-t-brand-olive" />
    </div>
  ),
});

type Invoice = { id: string; project_id: string; project_name: string; invoice_number: string; status: string | null; issue_date: string; due_date: string | null; total: number; currency: string };
type Payment = { invoice_id: string; amount: number; payment_date: string | null };
type CompanyOption = { id: string; label: string };

const fmtDate = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");
const field = "h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

/**
 * Statement of Account for any company: every invoice across the company's projects (drafts and cancelled
 * left out), what has been paid against each, and the balance. Downloads as the Mutant SOA PDF or a CSV.
 */
export default function StatementOfAccountModal({ companyId: initialCompany, companies, startViewing = false, onClose }: { companyId?: string | null; companies?: CompanyOption[]; startViewing?: boolean; onClose: () => void }) {
  const [companyId, setCompanyId] = useState(initialCompany ?? "");
  const [query, setQuery] = useState("");
  const [company, setCompany] = useState<(AccountCompanyForPDF & { id: string }) | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [viewing, setViewing] = useState(startViewing);

  useEffect(() => {
    if (!companyId) return;
    let alive = true;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const [{ data: co, error: coErr }, { data: projects, error: pErr }] = await Promise.all([
          supabaseClient.from("companies").select("id, name, legal_name, website, street_address, postal_code, trn, town, country").eq("id", companyId).maybeSingle(),
          supabaseClient.from("projects").select("id, name").eq("company_id", companyId),
        ]);
        if (coErr || pErr) throw coErr ?? pErr;
        const names = new Map((projects ?? []).map((p) => [p.id as string, p.name as string]));
        const ids = [...names.keys()];
        const { data: inv, error: iErr } = ids.length
          ? await supabaseClient.from("invoices").select("id, project_id, invoice_number, status, issue_date, due_date, total, currency").eq("invoice_type", "invoice").in("project_id", ids).not("status", "in", "(cancelled,draft)").order("issue_date")
          : { data: [], error: null };
        if (iErr) throw iErr;
        const rows: Invoice[] = (inv ?? []).map((i) => ({ ...i, project_id: i.project_id as string, project_name: names.get(i.project_id as string) ?? "–", total: Number(i.total) || 0, currency: (i.currency as string) || "AED" }) as Invoice);
        const { data: pay, error: payErr } = rows.length ? await supabaseClient.from("invoice_payments").select("invoice_id, amount, payment_date").in("invoice_id", rows.map((r) => r.id)) : { data: [], error: null };
        if (payErr) throw payErr;
        if (!alive) return;
        setCompany(co as AccountCompanyForPDF & { id: string });
        setInvoices(rows);
        setPayments((pay ?? []).map((p) => ({ invoice_id: p.invoice_id as string, amount: Number(p.amount) || 0, payment_date: (p.payment_date as string | null) ?? null })));
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Couldn't load this company's invoices.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [companyId]);

  const badRange = Boolean(from && to && from > to);
  const shown = useMemo(() => invoices.filter((i) => (!from || i.issue_date.slice(0, 10) >= from) && (!to || i.issue_date.slice(0, 10) <= to)), [invoices, from, to]);
  const paidBy = useMemo(() => payments.reduce<Record<string, number>>((m, p) => ((m[p.invoice_id] = (m[p.invoice_id] ?? 0) + p.amount), m), {}), [payments]);
  // Date of the latest payment against each invoice.
  const paidOn = useMemo(
    () =>
      payments.reduce<Record<string, string>>((m, p) => {
        const day = p.payment_date?.slice(0, 10);
        if (day && (!m[p.invoice_id] || day > m[p.invoice_id])) m[p.invoice_id] = day;
        return m;
      }, {}),
    [payments],
  );
  const shownIds = new Set(shown.map((i) => i.id));
  const shownPayments = payments.filter((p) => shownIds.has(p.invoice_id));
  const invoiced = shown.reduce((s, i) => s + i.total, 0);
  const paid = shown.reduce((s, i) => s + Math.min(i.total, paidBy[i.id] ?? 0), 0);
  const balance = shown.reduce((s, i) => s + Math.max(0, i.total - (paidBy[i.id] ?? 0)), 0);
  const today = dubaiDate();
  // Balance due = outstanding on invoices due today or earlier (Dubai date); Not due = due after today.
  const notDue = shown.reduce((s, i) => s + (i.due_date && i.due_date.slice(0, 10) > today ? Math.max(0, i.total - (paidBy[i.id] ?? 0)) : 0), 0);
  const pastDue = Math.max(0, balance - notDue);
  const currency = shown[0]?.currency ?? "AED";
  const period = from || to ? `${from ? fmtDate(from) : "Beginning"} to ${to ? fmtDate(to) : "Present"}` : "All dates";

  function exportCsv() {
    if (!company) return;
    const rows = [
      ["Statement of Account", company.name],
      ["Period", period],
      [""],
      ["Invoice number", "Project", "Invoice date", "Due date", "Paid on", "Status", "Total", "Paid", "Balance"],
      ...shown.map((i) => {
        const p = paidBy[i.id] ?? 0;
        return [i.invoice_number, i.project_name, i.issue_date.slice(0, 10), i.due_date?.slice(0, 10) ?? "", paidOn[i.id] ?? "", i.status ?? "", i.total, p, Math.max(0, i.total - p)];
      }),
      [""],
      ["Total invoiced", invoiced],
      ["Total paid", paid],
      ["Not due", notDue],
      ["Balance due", pastDue],
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `SOA_${company.name.replace(/[^a-z0-9]+/gi, "_")}_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const matches = (companies ?? []).filter((c) => c.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 50);

  // Rendered on <body> so the app header and sidebar can never sit on top of it.
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-start justify-center overflow-y-auto bg-black/30 p-4 sm:p-8" onClick={onClose}>
      <div className="w-full max-w-4xl rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Statement of account">
        <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Statement of account</h2>
            <p className="text-sm text-slate-500">{company ? company.name : "Every invoice under one company, with payments and the balance due."}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {viewing && !company ? (
          <div className="flex h-[80vh] items-center justify-center">
            {error ? <p className="text-sm text-rose-600">{error}</p> : <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-olive-tint border-t-brand-olive" />}
          </div>
        ) : viewing && company ? (
          <div className="flex h-[80vh] flex-col">
            <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-2">
              <button type="button" onClick={() => setViewing(false)} className="text-sm font-semibold text-brand-olive hover:underline">
                ← Back to the list
              </button>
              <span className="text-xs text-slate-500">{period}</span>
            </div>
            <div className="flex-1 overflow-hidden">
              <SOAViewer
                clientName={company.name}
                company={company}
                invoices={shown.map((i) => ({ id: i.id, issue_date: i.issue_date, due_date: i.due_date, invoice_number: i.invoice_number, project_name: i.project_name, total: i.total, currency: i.currency }))}
                payments={shownPayments}
                accountBalance={balance}
                period={period}
              />
            </div>
          </div>
        ) : (
        <div className="space-y-5 px-6 py-5">
          {!initialCompany && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Company</p>
              {companyId && company ? (
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-slate-900">{company.name}</span>
                  <button type="button" onClick={() => { setCompanyId(""); setCompany(null); setInvoices([]); setPayments([]); }} className="text-xs font-semibold text-brand-olive hover:underline">
                    Change
                  </button>
                </div>
              ) : (
                <div>
                  <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search companies" className={`${field} w-full`} />
                  <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200">
                    {matches.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setCompanyId(c.id)} className="block w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-50">
                          {c.label}
                        </button>
                      </li>
                    ))}
                    {!matches.length && <li className="px-3 py-2 text-sm text-slate-500">No companies match.</li>}
                  </ul>
                </div>
              )}
            </div>
          )}

          {companyId && (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <div className="text-xs font-medium text-slate-600">
                  Invoice dates
                  <DateRangePicker className="mt-1 w-72" from={from} to={to} onChange={(nextFrom, nextTo) => { setFrom(nextFrom); setTo(nextTo); }} />
                </div>
                {(from || to) && (
                  <button type="button" onClick={() => { setFrom(""); setTo(""); }} className="h-10 px-2 text-xs font-semibold text-slate-500 hover:text-slate-800">
                    All dates
                  </button>
                )}
                <span className="flex-1" />
                <button type="button" disabled={loading || !!error || badRange || !shown.length} onClick={() => setViewing(true)} className="h-10 rounded-full bg-brand-brown px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  View statement
                </button>
                <button type="button" disabled={loading || !!error || badRange || !shown.length} onClick={exportCsv} aria-label="Export to Excel" title="Export to Excel" className={`h-10 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 ${PHONE_ICON_BUTTON}`}>
                  <ActionLabel icon="excel" label="Export Excel" />
                </button>
                {company && (
                  <SOADownload
                    clientName={company.name}
                    company={company}
                    invoices={shown.map((i) => ({ id: i.id, issue_date: i.issue_date, due_date: i.due_date, invoice_number: i.invoice_number, project_name: i.project_name, total: i.total, currency: i.currency }))}
                    payments={shownPayments}
                    accountBalance={balance}
                    period={period}
                    disabled={loading || !!error || badRange || !shown.length}
                  />
                )}
              </div>
              {badRange && <p className="text-sm text-rose-600">The start date must be on or before the end date.</p>}
              {error && <p className="text-sm text-rose-600">{error}</p>}

              <div className="grid gap-3 sm:grid-cols-5">
                {([
                  ["Invoices", String(shown.length), "#2F4AA8", invoiced ? `${formatMoney(invoiced, currency)} invoiced` : "In this period"],
                  ["Invoiced", formatMoney(invoiced, currency), "#6B3FB8", `Across ${shown.length} invoice${shown.length === 1 ? "" : "s"}`],
                  ["Paid", formatMoney(paid, currency), "var(--g-3b6212)", invoiced ? `${Math.round((paid / invoiced) * 100)}% of invoiced` : "Nothing invoiced"],
                  ["Not due", formatMoney(notDue, currency), "#1F6B6B", "Due later"],
                  ["Balance due", formatMoney(pastDue, currency), "#B23A68", pastDue > 0 ? "Overdue now" : "Nothing overdue"],
                ] as const).map(([label, value, ink, note]) => (
                  <div key={label} className="flex flex-col rounded-[20px] border border-[#ECEAE4] bg-white px-4 py-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: ink }}>{label}</p>
                    <p className={`mt-2 text-[22px] font-semibold leading-none tracking-[-0.03em] tabular-nums ${label === "Balance due" && pastDue > 0 ? "text-[#B3261E]" : "text-[#111111]"}`}>{loading ? "…" : value}</p>
                    <p className="mt-2 truncate text-[12px] text-[#8F8D87]">{loading ? " " : note}</p>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-2">Invoice</th>
                      <th className="px-3 py-2">Project</th>
                      <th className="px-3 py-2">Invoice date</th>
                      <th className="px-3 py-2">Due date</th>
                      <th className="px-3 py-2">Paid on</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={8} className="px-3 py-6 text-center text-slate-500">Loading invoices…</td>
                      </tr>
                    ) : shown.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-3 py-6 text-center text-slate-500">No invoices for this company{from || to ? " in these dates" : ""}.</td>
                      </tr>
                    ) : (
                      shown.map((i) => {
                        const p = paidBy[i.id] ?? 0;
                        const due = Math.max(0, i.total - p);
                        const overdue = due > 0 && i.due_date && i.due_date.slice(0, 10) <= today;
                        return (
                          <tr key={i.id} className="border-b border-slate-100 last:border-b-0">
                            <td className="px-3 py-2 font-medium text-slate-900">{i.invoice_number}</td>
                            <td className="px-3 py-2 text-slate-600">{i.project_name}</td>
                            <td className="px-3 py-2 text-slate-600">{fmtDate(i.issue_date)}</td>
                            <td className={`px-3 py-2 ${overdue ? "font-semibold text-rose-700" : "text-slate-600"}`}>{fmtDate(i.due_date)}</td>
                            <td className="px-3 py-2 text-slate-600">{paidOn[i.id] ? fmtDate(paidOn[i.id]) : "—"}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-900">{formatMoney(i.total, i.currency)}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-600">{formatMoney(p, i.currency)}</td>
                            <td className={`px-3 py-2 text-right font-semibold tabular-nums ${due > 0 ? "text-slate-900" : "text-green-700"}`}>{due > 0 ? formatMoney(due, i.currency) : "Paid"}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
