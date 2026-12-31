"use client";

import { useUrlParam } from "@/lib/useUrlParam";
import { useEffect, useMemo, useRef, useState } from "react";
import StatementOfAccountModal from "@/components/StatementOfAccountModal";
import Link from "next/link";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import RequireAdmin from "@/components/RequireAdmin";
import { formatMoney as sharedFormatMoney } from "@/lib/money";

type AccountClient = {
  id: string;
  company_id: string | null;
  client_name: string;
  industry: string | null;
  avatar_url: string | null;
  client_type: string | null;
  client_category: string | null;
  client_since: string | null;
  end_date: string | null;
  services_signed: string[];
  contract_type: string | null;
  invoice_due_day: string | null;
  retainer_fee: number;
  service_based_fee: number;
  adhoc_fee: number;
  currency: string;
  created_at: string | null;
};

type MoaState = "signed" | "sent" | "none";

/** One client on the Accounts list: a company with an account set up, a signed MOA, or open invoices. */
type Row = {
  key: string;
  companyId: string | null;
  account: AccountClient | null;
  name: string;
  invoiceCount: number;
  openCount: number;
  openTotal: number;
  moa: MoaState;
  /** Private link token for the client's statement page. */
  statementToken: string | null;
  /** Contact on the latest invoice: who the statement is sent to. */
  contact: { name: string | null; email: string | null; phone: string | null; date: string };
};

const OPEN_STATUSES = ["active", "sent", "overdue", "partially_paid"];

type InvoiceRow = {
  id: string;
  client_name: string;
  total: number;
  status: string | null;
  issue_date: string | null;
  contact_name: string | null;
  client_email: string | null;
  client_phone: string | null;
  project: { company_id: string | null } | null;
};

/** Every issued invoice (drafts and cancelled left out), paged past Supabase's 1,000-row limit. */
async function loadInvoices(): Promise<InvoiceRow[]> {
  const all: InvoiceRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseClient
      .from("invoices")
      .select("id, client_name, total, status, issue_date, contact_name, client_email, client_phone, project:projects(company_id)")
      .eq("invoice_type", "invoice")
      .not("status", "in", "(cancelled,draft)")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...((data ?? []) as unknown as InvoiceRow[]));
    if (!data || data.length < 1000) return all;
  }
}

/** Open invoices from this far back count as a current client. */
const OPEN_INVOICE_DAYS = 90;

function formatCurrency(amount: number, currency: string = "AED"): string {
  return sharedFormatMoney(Math.round(amount), currency, 0);
}

function formatContractType(type: string | null): string {
  if (!type) return "—";
  const map: Record<string, string> = {
    service_based: "Service-Based",
    "3_month": "3-Month Contract",
    "6_month": "6-Month Contract",
    "12_month": "12-Month Contract",
    project_based: "Project-Based",
  };
  return map[type] || type;
}

function monthlyFee(client: AccountClient | null): number {
  return client ? client.retainer_fee + client.service_based_fee + client.adhoc_fee : 0;
}

export default function AccountsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useUrlParam<"open" | "all">("scope", "open", ["open", "all"]);
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [statementFor, setStatementFor] = useState<{ companyId: string; view: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const since = new Date(Date.now() - OPEN_INVOICE_DAYS * 86_400_000).toISOString().slice(0, 10);
        const [{ data, error: loadError }, { data: moas }, allInvoices, { data: deletions }, { data: companyRows }] = await Promise.all([
          supabaseClient.from("account_clients").select("*").order("created_at", { ascending: false }),
          supabaseClient.from("company_documents").select("company_id, status").eq("doc_type", "moa"),
          loadInvoices(),
          supabaseClient.from("invoice_deletions").select("invoice_id"),
          supabaseClient.from("companies").select("id, name, legal_name, statement_token"),
        ]);
        if (!alive) return;
        if (loadError) throw new Error(loadError.message);

        const signed = new Set<string>();
        const sent = new Set<string>();
        ((moas ?? []) as { company_id: string; status: string }[]).forEach((moa) => {
          if (moa.status === "signed") signed.add(moa.company_id);
          else sent.add(moa.company_id);
        });
        const moaFor = (companyId: string | null): MoaState => (companyId && signed.has(companyId) ? "signed" : companyId && sent.has(companyId) ? "sent" : "none");

        const companies = (companyRows ?? []) as { id: string; name: string; legal_name: string | null; statement_token: string | null }[];
        const tokenFor = new Map(companies.map((company) => [company.id, company.statement_token]));
        const companyName = new Map(companies.map((company) => [company.id, company.name]));
        // Invoices carry the legal name (older ones the company name).
        const companyByName = new Map(companies.flatMap((company) => [[company.name.trim().toLowerCase(), company.id], ...(company.legal_name ? [[company.legal_name.trim().toLowerCase(), company.id]] : [])] as [string, string][]));
        const deleted = new Set(((deletions ?? []) as { invoice_id: string }[]).map((row) => row.invoice_id));

        const byCompany = new Map<string, Row>();
        const rowFor = (companyId: string, name: string): Row => {
          const existing = byCompany.get(companyId);
          if (existing) return existing;
          const row: Row = { key: companyId, companyId, account: null, name, invoiceCount: 0, openCount: 0, openTotal: 0, moa: moaFor(companyId), statementToken: tokenFor.get(companyId) ?? null, contact: { name: null, email: null, phone: null, date: "" } };
          byCompany.set(companyId, row);
          return row;
        };

        const accounts = ((data ?? []) as AccountClient[]).map((c) => ({
          ...c,
          services_signed: Array.isArray(c.services_signed) ? c.services_signed : [],
          retainer_fee: Number(c.retainer_fee) || 0,
          service_based_fee: Number(c.service_based_fee) || 0,
          adhoc_fee: Number(c.adhoc_fee) || 0,
        }));
        const unlinked: Row[] = [];
        accounts.forEach((account) => {
          if (account.company_id) {
            const row = rowFor(account.company_id, companyName.get(account.company_id) ?? account.client_name);
            if (!row.account) row.account = account;
          } else {
            unlinked.push({ key: account.id, companyId: null, account, name: account.client_name, invoiceCount: 0, openCount: 0, openTotal: 0, moa: "none", statementToken: null, contact: { name: null, email: null, phone: null, date: "" } });
          }
        });
        signed.forEach((companyId) => {
          if (companyName.has(companyId)) rowFor(companyId, companyName.get(companyId)!);
        });
        allInvoices.forEach((invoice) => {
          if (deleted.has(invoice.id)) return;
          const companyId = invoice.project?.company_id || companyByName.get((invoice.client_name || "").trim().toLowerCase());
          if (!companyId) return;
          const name = companyName.get(companyId) || invoice.client_name;
          if (/^mutant( media)?$/i.test(name.trim())) return; // Our own internal invoices.
          const row = rowFor(companyId, name);
          row.invoiceCount += 1;
          if ((invoice.client_email || invoice.client_phone) && (invoice.issue_date ?? "") >= row.contact.date) {
            row.contact = { name: invoice.contact_name, email: invoice.client_email, phone: invoice.client_phone, date: invoice.issue_date ?? "" };
          }
          if (OPEN_STATUSES.includes(invoice.status ?? "") && (invoice.issue_date ?? "") >= since) {
            row.openCount += 1;
            row.openTotal += Number(invoice.total) || 0;
          }
        });

        setRows([...byCompany.values(), ...unlinked].filter((row) => row.invoiceCount > 0).sort((a, b) => a.name.localeCompare(b.name)));
        setError(null);
      } catch (err) {
        if (alive) {
          setError(err instanceof Error ? err.message : "Failed to load clients.");
          setRows([]);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const filteredRows = useMemo(() => {
    let result = rows;
    if (scope === "open") result = result.filter((row) => row.openCount > 0);
    if (categoryFilter) result = result.filter((row) => row.account?.client_category === categoryFilter);
    const term = search.trim().toLowerCase();
    if (term) {
      result = result.filter((row) =>
        [row.name, row.account?.industry, row.account?.client_type, row.account?.contract_type].filter(Boolean).join(" ").toLowerCase().includes(term),
      );
    }
    return result;
  }, [rows, search, scope, categoryFilter]);

  const accounts = rows.map((row) => row.account).filter((a): a is AccountClient => !!a);
  const noMoa = rows.filter((row) => row.moa !== "signed").length;
  const outstanding = rows.reduce((sum, row) => sum + row.openTotal, 0);

  return (
    <RequireAdmin>
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-baseline gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Accounts</h1>
        <span className="text-lg text-slate-400">{loading ? "" : rows.length.toLocaleString("en-GB")}</span>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Clients</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{rows.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">{noMoa} without a signed MOA</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Open invoices</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{formatCurrency(outstanding)}</p>
          <p className="mt-0.5 text-xs text-slate-500">{rows.reduce((sum, row) => sum + row.openCount, 0)} invoices from the last {OPEN_INVOICE_DAYS} days</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Monthly fees</p>
          <p className="mt-1 text-xl font-semibold text-brand-olive">{formatCurrency(accounts.reduce((sum, c) => sum + c.retainer_fee + c.service_based_fee, 0))}</p>
          <p className="mt-0.5 text-xs text-slate-500">Retainer and service fees</p>
        </div>
      </div>

      {statementFor && <StatementOfAccountModal companyId={statementFor.companyId} startViewing={statementFor.view} onClose={() => setStatementFor(null)} />}

      {/* View tabs */}
      <div className="flex gap-1 border-b border-slate-200">
        {([
          ["open", "Open", rows.filter((row) => row.openCount > 0).length],
          ["all", "All", rows.length],
        ] as const).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setScope(key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${scope === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {label} <span className="text-slate-400">{loading ? "" : count}</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 max-w-64 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
          aria-label="Filter by account type"
        >
          <option value="">All accounts</option>
          <option value="active_retainer">Retainer</option>
          <option value="project_based">One-time project</option>
        </select>
        <div className="ml-auto flex items-center gap-3">
          <span className="text-xs text-slate-500">{filteredRows.length} of {rows.length} clients</span>
          <div className="relative">
            <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
              aria-label="Search clients, industries or contracts"
              className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">Loading clients...</div>
      ) : error ? (
        <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
      ) : filteredRows.length === 0 ? (
        <div className="flex h-40 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white text-center">
          <p className="text-sm font-semibold text-slate-800">{search || categoryFilter || scope === "open" ? (scope === "open" && !search && !categoryFilter ? "No open invoices" : "No clients found") : "No clients yet"}</p>
          <p className="mt-1 text-xs text-slate-500">{search || categoryFilter || scope === "open" ? "Try another search or filter." : "Clients show here once they have an invoice."}</p>
        </div>
      ) : (
        <ClientTable rows={filteredRows} onStatement={(companyId, view) => setStatementFor({ companyId, view })} />
      )}
    </div>
    </RequireAdmin>
  );
}

const CONTRACT_BADGE = "inline-flex whitespace-nowrap rounded-full bg-brand-olive-tint px-2 py-0.5 text-[11px] font-semibold text-brand-olive";

const ICON_BUTTON = "flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:bg-slate-50";

function ClientTable({ rows, onStatement }: { rows: Row[]; onStatement: (companyId: string, view: boolean) => void }) {
  const hasContract = rows.some((row) => row.account?.contract_type);
  const totalOpen = rows.reduce((sum, row) => sum + row.openTotal, 0);
  const totalFees = rows.reduce((sum, row) => sum + monthlyFee(row.account), 0);

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Client</th>
            {hasContract && <th className="px-3 py-3 font-semibold">Contract</th>}
            <th className="px-3 py-3 text-right font-semibold">Open invoices</th>
            <th className="px-3 py-3 text-right font-semibold">Monthly fee</th>
            <th className="px-4 py-3 text-right font-semibold"><span className="sr-only">Statement</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => {
            const fee = monthlyFee(row.account);
            const avatar = row.account?.avatar_url;
            const name = (
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive-tint text-xs font-semibold text-brand-olive">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : row.name.charAt(0).toUpperCase()}
                </span>
                <span className="font-medium text-slate-900 group-hover:text-brand-olive">{row.name}</span>
                {row.moa === "none" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">No MOA</span>}
                {row.moa === "sent" && <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">MOA sent, not signed</span>}
              </span>
            );
            return (
              <tr key={row.key} className="group hover:bg-slate-50/60">
                <td className="px-4 py-2.5">{row.account ? <Link href={`/accounts/${row.account.id}`}>{name}</Link> : name}</td>
                {hasContract && (
                  <td className="px-3 py-2.5">{row.account?.contract_type ? <span className={CONTRACT_BADGE}>{formatContractType(row.account.contract_type)}</span> : <span className="text-slate-400">—</span>}</td>
                )}
                <td className="px-3 py-2.5 text-right text-slate-700">
                  {row.openCount > 0 ? (
                    <>
                      <span className="text-xs text-slate-500">{row.openCount} · </span>
                      <span className="font-semibold text-slate-900">{formatCurrency(row.openTotal)}</span>
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                <td className={`px-3 py-2.5 text-right font-semibold ${fee > 0 ? "text-slate-900" : "text-slate-400"}`}>
                  {fee > 0 ? formatCurrency(fee, row.account?.currency) : "—"}
                </td>
                <td className="px-4 py-2.5 text-right">
                  {row.companyId && (
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" onClick={() => onStatement(row.companyId!, true)} title="View PDF" aria-label="View PDF" className={ICON_BUTTON}>
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                      </button>
                      <StatementShareMenu row={row} />
                      <button type="button" onClick={() => onStatement(row.companyId!, false)} title="Edit" aria-label="Edit" className={ICON_BUTTON}>
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200 bg-slate-50 text-xs font-semibold">
            <td colSpan={hasContract ? 2 : 1} className="px-4 py-3 text-slate-500">Total</td>
            <td className="px-3 py-3 text-right text-slate-900">{formatCurrency(totalOpen)}</td>
            <td className="px-3 py-3 text-right text-slate-900">{formatCurrency(totalFees)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Share a client's statement: its private page link, by copy, email or WhatsApp. Same menu as invoices. */
function StatementShareMenu({ row }: { row: Row }) {
  // Where the menu opens (viewport position). It floats above the table so the table's scroll box can't clip it.
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = at !== null;
  const setOpen = (value: boolean) => {
    if (!value) return setAt(null);
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setAt({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
  };

  useEffect(() => {
    if (!open) return;
    function handler(event: MouseEvent) {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setAt(null);
    }
    const close = () => setAt(null);
    document.addEventListener("mousedown", handler);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handler);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  if (!row.statementToken) return null;
  const url = `${window.location.origin}/public/statement/${row.statementToken}`;
  const greeting = row.contact.name?.trim().split(/\s+/)[0] || row.name;
  const message = `Hi ${greeting}, here is your statement of account from Mutant Media: ${url}`;
  const phone = (row.contact.phone || "").replace(/[^0-9]/g, "");
  const item = "block w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-brand-olive-tint";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link", url);
    }
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setOpen(false);
    }, 1200);
  }

  return (
    <>
      <button ref={buttonRef} type="button" onClick={() => setOpen(!open)} className="h-8 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50">
        Share
      </button>
      {at && createPortal(
        <div ref={menuRef} style={{ top: at.top, right: at.right }} className="fixed z-[100] w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-left shadow-lg">
          <button type="button" onClick={() => void copy()} className={item}>{copied ? "Link copied" : "Copy link"}</button>
          <a href={url} target="_blank" rel="noreferrer" className={item} onClick={() => setOpen(false)}>Open external statement</a>
          <a
            href={`mailto:${row.contact.email ?? ""}?subject=${encodeURIComponent(`Mutant Media: Statement of account for ${row.name}`)}&body=${encodeURIComponent(message)}`}
            className={item}
            onClick={() => setOpen(false)}
          >
            Send by email
          </a>
          <a href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={item} onClick={() => setOpen(false)}>
            Send on WhatsApp
          </a>
        </div>,
        document.body,
      )}
    </>
  );
}
