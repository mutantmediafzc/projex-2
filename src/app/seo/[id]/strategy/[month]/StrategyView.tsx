"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import { articleKind, monthLabel, shiftMonth } from "@/lib/seoArticles";
import { DELIVERABLES, TARGET_METRICS, strategyTitle, type StrategyAi, type StrategyData, type StrategyDeliverables, type StrategyRow } from "@/lib/seoStrategy";
import FocusCountries from "@/components/strategy/FocusCountries";
import LoadingBlock from "@/components/LoadingBlock";

type Article = { id: string; title: string | null; scheduled_date: string | null; content_type: "on_page" | "press_release"; platforms: ("website" | "linkedin" | "press_distribution" | "google_business_profile")[] | null; status: string };
type Loaded = { strategy: StrategyRow; clientName: string; articles: Article[]; monthTargets: Partial<StrategyDeliverables> | null };

/** How many of each deliverable the month's calendar already lists. */
function listedCounts(articles: Article[]): Record<keyof StrategyDeliverables, number> {
  const has = (a: Article, p: string) => (a.platforms ?? []).includes(p as never);
  return {
    on_page: articles.filter((a) => a.content_type === "on_page").length,
    linkedin: articles.filter((a) => has(a, "linkedin")).length,
    gmb: articles.filter((a) => has(a, "google_business_profile")).length,
    pr: articles.filter((a) => a.content_type === "press_release").length,
  };
}

const PENDING_LABEL: Record<keyof StrategyDeliverables, [string, string, string]> = {
  on_page: ["website article", "website articles", "On-page · Website, LinkedIn, Google Business Profile"],
  linkedin: ["LinkedIn article", "LinkedIn articles", "LinkedIn"],
  gmb: ["Google Business Profile post", "Google Business Profile posts", "Google Business Profile"],
  pr: ["press release", "press releases", "Press release"],
};

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("en-GB"));
const short = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
};

/** Same card as a report page, so the strategy reads and prints like the report. */
function Page({ id, kicker, title, children }: { id?: string; kicker: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="report-page mb-5 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-6">
      <p className="rp-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">{kicker}</p>
      <h2 className="rp-title mb-5 mt-1 text-xl font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rp-stat rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
      <p className="text-2xl font-bold leading-none text-slate-900">{value}</p>
      <p className="mt-2 text-xs leading-snug text-slate-500">{label}</p>
    </div>
  );
}

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

/**
 * One month's SEO & GEO strategy. In Cream (id) the team edits and publishes it; on the client's
 * shared link (shareToken) it is read-only and only shown once published.
 */
export default function StrategyView({ id = "", month, shareToken }: { id?: string; month: string; shareToken?: string }) {
  const readOnly = Boolean(shareToken);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<StrategyData | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Reordering priorities: drag by the grip, or use the arrows.
  const [dragArmed, setDragArmed] = useState<number | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [redrafting, setRedrafting] = useState(false);

  const load = useCallback(async () => {
    try {
      let result: Loaded;
      if (shareToken) {
        const res = await fetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/strategy?month=${month}`);
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((body as { error?: string }).error ?? "This strategy isn't available.");
        result = body as Loaded;
      } else {
        const [s, p, a] = await Promise.all([
          supabaseClient.from("seo_strategies").select("*").eq("project_id", id).eq("month", `${month}-01`).maybeSingle(),
          supabaseClient.from("social_projects").select("name, article_targets, company:companies(name)").eq("id", id).maybeSingle(),
          supabaseClient.from("website_blogs").select("id, title, scheduled_date, content_type, platforms, status").eq("project_id", id).gte("scheduled_date", `${month}-01`).lt("scheduled_date", `${shiftMonth(month, 1)}-01`).order("scheduled_date"),
        ]);
        if (!s.data) throw new Error(`There's no strategy for ${monthLabel(month)} yet. Add one from the Strategy tab.`);
        // Strategies drafted before AI plans existed: add the AI plan from the same report once.
        const sd = s.data.data as StrategyData | null;
        if (sd?.basedOn && !sd.ai) {
          const { data: session } = await supabaseClient.auth.getSession();
          const res = await fetch(`/api/seo/${id}/strategy-draft`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
            body: JSON.stringify({ aiFor: month }),
          }).catch(() => null);
          const filled = res?.ok ? ((await res.json().catch(() => ({}))) as { filled?: boolean }).filled : false;
          if (filled) {
            const again = await supabaseClient.from("seo_strategies").select("*").eq("id", s.data.id).maybeSingle();
            if (again.data) s.data = again.data;
          }
        }
        const company = (Array.isArray(p.data?.company) ? p.data?.company[0] : p.data?.company) as { name?: string } | null;
        const targets = (p.data?.article_targets ?? {}) as Record<string, Partial<StrategyDeliverables>>;
        result = { strategy: s.data as StrategyRow, clientName: company?.name || (p.data?.name as string) || "Client", articles: (a.data ?? []) as Article[], monthTargets: targets[month] ?? null };
      }
      setLoaded(result);
      setDraft(result.strategy.data);
      setTitle(result.strategy.title || strategyTitle(result.clientName, month));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the strategy");
    }
  }, [id, month, shareToken]);

  useEffect(() => {
    // Loading on mount: the state updates happen after the awaited fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (error) return <p className="p-6 text-sm text-rose-700">{error}</p>;
  if (!loaded || !draft)
    return (
      <div className="space-y-4 px-4 pt-4 sm:px-6 lg:px-8">
        <LoadingBlock className="h-16" label="Loading strategy" />
        {[0, 1, 2].map((i) => (
          <LoadingBlock key={i} className="h-48" showLabel={false} />
        ))}
      </div>
    );

  const { strategy, clientName, articles, monthTargets } = loaded;
  // The counts follow the month's targets on the Articles tab; the strategy's own numbers are only a fallback.
  const countFor = (key: keyof StrategyDeliverables) => {
    const target = monthTargets?.[key];
    return typeof target === "number" ? target : draft.deliverables?.[key] ?? null;
  };
  const listed = listedCounts(articles);
  const missing = (key: keyof StrategyDeliverables) => Math.max(0, (countFor(key) ?? 0) - listed[key]);
  // Every website article also goes to LinkedIn and Google Business Profile, so one row covers all three.
  const webMissing = missing("on_page");
  const pending = DELIVERABLES.map((x) => ({
    key: x.key,
    missing: x.key === "linkedin" || x.key === "gmb" ? Math.max(0, missing(x.key) - webMissing) : missing(x.key),
  })).filter((x) => x.missing > 0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(strategy.data) || title !== (strategy.title || strategyTitle(clientName, month));
  const name = monthLabel(month);
  const basedOn = draft.basedOn;
  const targets = TARGET_METRICS.map((m) => draft.targets?.find((t) => t.key === m.key) ?? { ...m, baseline: null, target: null });
  const set = (patch: Partial<StrategyData>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const ai = draft.ai;
  const setAi = (patch: Partial<StrategyAi>) => setDraft((d) => (d && d.ai ? { ...d, ai: { ...d.ai, ...patch } } : d));
  const moveAction = (from: number, to: number) =>
    setDraft((d) => {
      if (!d?.ai || to < 0 || to >= d.ai.actions.length) return d;
      const actions = [...d.ai.actions];
      const [item] = actions.splice(from, 1);
      actions.splice(to, 0, item);
      return { ...d, ai: { ...d.ai, actions } };
    });
  const movePriority = (from: number, to: number) =>
    setDraft((d) => {
      if (!d || to < 0 || to >= d.priorities.length) return d;
      const list = [...d.priorities];
      const [item] = list.splice(from, 1);
      list.splice(to, 0, item);
      return { ...d, priorities: list };
    });

  async function save(status?: "draft" | "published") {
    setSaving(true);
    setNotice(null);
    const next = { title, data: draft, status: status ?? strategy.status, updated_at: new Date().toISOString() };
    const { error: saveError } = await supabaseClient.from("seo_strategies").update(next).eq("id", strategy.id);
    setSaving(false);
    if (saveError) return setError(saveError.message);
    setLoaded((l) => (l ? { ...l, strategy: { ...l.strategy, ...next, data: draft! } as StrategyRow } : l));
    setNotice(status === "published" ? "Published. The client sees it in their portal." : status === "draft" ? "Unpublished. It's hidden from the client." : "Saved.");
  }

  async function redraftAi() {
    if (!loaded) return;
    setRedrafting(true);
    setNotice(null);
    try {
      const { data: session } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/seo/${id}/strategy-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
        body: JSON.stringify({ aiFor: month, force: true }),
      });
      const body = (await res.json().catch(() => ({}))) as { filled?: boolean; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not redraft the AI section");
      const again = await supabaseClient.from("seo_strategies").select("*").eq("id", loaded.strategy.id).maybeSingle();
      if (again.data) {
        const fresh = again.data as StrategyRow;
        // Keep any unsaved edits elsewhere; take only the new AI section.
        setDraft((d) => (d ? { ...d, ai: fresh.data.ai } : d));
        setLoaded((l) => (l ? { ...l, strategy: { ...l.strategy, data: { ...l.strategy.data, ai: fresh.data.ai } } } : l));
      }
      setNotice(body.filled ? "AI section redrafted." : "There's no AI data in that report to draft from.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not redraft the AI section");
    } finally {
      setRedrafting(false);
    }
  }

  function print() {
    const before = document.title;
    document.title = title;
    window.print();
    document.title = before;
  }

  return (
    <div className="report-root px-4 pb-10 pt-4 sm:px-6 lg:px-8 print:p-0">
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm 0; }
          html { font-size: 11.5px; }
          html, body { background: #F5EDE1 !important; }
          body *:not(:has(.report-root)):not(.report-root):not(.report-root *) { display: none !important; }
          *:has(.report-root) { display: block !important; overflow: visible !important; height: auto !important; min-height: 0 !important; max-height: none !important; position: static !important; margin: 0 !important; padding: 0 !important; width: auto !important; background: transparent !important; }
          .report-root { padding: 0 12mm !important; font-family: Lato, "Helvetica Neue", Arial, sans-serif; color: #2B2118; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .report-page { margin: 0 0 5mm !important; padding: 6mm !important; border: 1px solid #D9CEBB !important; border-radius: 8px !important; background: #FFFFFF !important; }
          .rp-title, .rp-kicker, h2, h3 { break-after: avoid; }
          .rp-stat, .rp-box, tr { break-inside: avoid; }
          .rp-table thead tr { background: #E9DFCC !important; }
          input, textarea { border: 0 !important; padding: 0 !important; resize: none; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {readOnly ? (
        <div className="no-print mb-4 rounded-2xl border border-slate-200 bg-white p-5">
          <a href={`/seo/view/${shareToken}?tab=strategy`} className="text-sm text-slate-500 hover:text-brand-olive">
            ← All strategies
          </a>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
              <p className="text-sm text-slate-500">Prepared by Mutant Media{basedOn ? ` · based on the ${monthLabel(basedOn)} report` : ""}</p>
            </div>
            <button type="button" onClick={print} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90">
              Download PDF
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="no-print mb-3 flex items-center gap-2 text-sm">
            <Link href="/seo" className="text-slate-500 hover:text-brand-olive">
              SEO &amp; GEO
            </Link>
            <span className="text-slate-300">/</span>
            <Link href={`/seo/${id}`} className="text-slate-500 hover:text-brand-olive">
              {clientName}
            </Link>
            <span className="text-slate-300">/</span>
            <Link href={`/seo/${id}?tab=analytics`} className="text-slate-500 hover:text-brand-olive">
              Strategy
            </Link>
          </div>
          <div className="no-print mb-4 rounded-2xl border border-slate-200 bg-white p-5">
            <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Strategy title" className="w-full rounded-lg border border-transparent px-1 py-1 text-xl font-semibold text-slate-900 hover:border-slate-200 focus:border-brand-olive focus:outline-none" />
            <p className="px-1 text-sm text-slate-500">
              {name}
              {basedOn ? ` · drafted from the ${monthLabel(basedOn)} report` : ""}
              <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${strategy.status === "published" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{strategy.status === "published" ? "Published to client" : "Draft"}</span>
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
                {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
              </button>
              <button type="button" disabled={saving} onClick={() => void save(strategy.status === "published" ? "draft" : "published")} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
                {strategy.status === "published" ? "Unpublish" : "Publish to client"}
              </button>
              <div className="flex-1" />
              {/* The PDF is the client portal's version of the strategy (opens in a new tab and prints). */}
              <a href={`/print/seo-strategy/${id}/${month}`} target="_blank" rel="noopener noreferrer" className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90">
                Download PDF
              </a>
            </div>
            {notice && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
          </div>
        </>
      )}

      {/* Cover line for the PDF */}
      <div className="print-only mb-5 hidden">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-slate-500">Prepared by Mutant Media for {clientName}</p>
      </div>

      <Page id="focus" kicker={name} title="Our focus this month">
        {readOnly ? (
          <p className="text-base leading-relaxed text-slate-800">{draft.focus || "–"}</p>
        ) : (
          <textarea value={draft.focus} onChange={(e) => set({ focus: e.target.value })} rows={3} placeholder="One or two sentences on what this month is about." className={input} />
        )}
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ...(ai?.targets ?? [])
              .filter((t) => t.key === "ai_named" || t.key === "ai_impressions")
              .map((t) => ({ key: t.key, value: t.key === "ai_named" && t.outOf ? `${fmt(t.target)} of ${t.outOf}` : fmt(t.target), label: `${t.label} target` })),
            ...targets
              .filter((t) => ["clicks", "top10", "leads", "search_queries"].includes(t.key))
              .map((t) => ({ key: t.key, value: fmt(t.target), label: `${t.label} target` })),
          ]
            .slice(0, 4)
            .map((t) => (
              <Stat key={t.key} value={t.value} label={t.label} />
            ))}
        </div>
      </Page>

      {(!readOnly || draft.countries?.priority?.length || draft.countries?.secondary?.length) && (
        <Page id="countries" kicker="Markets" title="Focused countries">
          <FocusCountries value={draft.countries} readOnly={readOnly} onChange={(countries) => set({ countries })} />
        </Page>
      )}

      {(ai || !readOnly) && (
        <Page id="ai" kicker="AI Search" title={`How we will grow AI visibility in ${name}`}>
          {!readOnly && basedOn && (
            <div className="no-print -mt-2 mb-4 flex flex-wrap items-center gap-3">
              <button type="button" disabled={redrafting} onClick={() => void redraftAi()} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
                {redrafting ? "Redrafting…" : `Redraft AI section from the ${monthLabel(basedOn)} report`}
              </button>
              <span className="text-xs text-slate-500">Replaces this AI section only. Everything else stays as it is.</span>
            </div>
          )}
          {!ai ? (
            <p className="text-sm text-slate-500">There&apos;s no AI data in the {basedOn ? monthLabel(basedOn) : "latest"} report yet, so there&apos;s no AI plan to draft.</p>
          ) : (
            <>
              {ai.targets.length > 0 && (
                <div className="rp-table-wrap overflow-x-auto rounded-xl border border-slate-200">
                  <table className="rp-table w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                        <th className="px-4 py-2.5">AI measure</th>
                        <th className="px-4 py-2.5 text-right">{basedOn ? short(basedOn) : "Last month"}</th>
                        <th className="px-4 py-2.5 text-right">{short(month)} target</th>
                        <th className="px-4 py-2.5 text-right">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ai.targets.map((t, i) => {
                        const change = t.baseline !== null && t.target !== null ? t.target - t.baseline : null;
                        const of = t.outOf ? ` of ${t.outOf}` : "";
                        return (
                          <tr key={t.key} className="border-t border-slate-100">
                            <td className="px-4 py-2.5 text-slate-800">{t.label}</td>
                            <td className="px-4 py-2.5 text-right text-slate-600">{fmt(t.baseline)}{of}</td>
                            <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                              {readOnly ? (
                                `${fmt(t.target)}${of}`
                              ) : (
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  value={t.target ?? ""}
                                  onChange={(e) => {
                                    const next = [...ai.targets];
                                    next[i] = { ...t, target: e.target.value === "" ? null : Number(e.target.value) };
                                    setAi({ targets: next });
                                  }}
                                  className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-right text-sm font-semibold focus:border-brand-olive focus:outline-none"
                                />
                              )}
                            </td>
                            <td className={`px-4 py-2.5 text-right text-xs font-semibold ${change === null ? "text-slate-400" : change >= 0 ? "text-green-700" : "text-rose-600"}`}>
                              {change === null ? "–" : `${change >= 0 ? "+" : ""}${change.toLocaleString("en-GB")}${t.baseline && !t.outOf ? ` (${change >= 0 ? "+" : ""}${Math.round((change / t.baseline) * 100)}%)` : ""}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {ai.actions.length > 0 || !readOnly ? (
                <div className="mt-5">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">What we will do for AI search</p>
                  <div className="space-y-3">
                    {ai.actions.map((p, i) => (
                      <div key={i} className="rp-box flex gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-olive text-sm font-bold text-white">{i + 1}</span>
                        <div className="min-w-0 flex-1 space-y-2">
                          {readOnly ? (
                            <>
                              <p className="font-semibold text-slate-900">{p.title}</p>
                              <p className="text-sm leading-relaxed text-slate-700">{p.detail}</p>
                            </>
                          ) : (
                            <>
                              <input value={p.title} placeholder="AI action" onChange={(e) => setAi({ actions: ai.actions.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} className={`${input} font-semibold`} />
                              <textarea value={p.detail} rows={2} placeholder="What we will do and why" onChange={(e) => setAi({ actions: ai.actions.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)) })} className={input} />
                              <div className="no-print flex items-center gap-4 text-xs font-semibold text-slate-500">
                                <button type="button" disabled={i === 0} onClick={() => moveAction(i, i - 1)} className="hover:text-slate-900 disabled:opacity-30">
                                  ↑ Move up
                                </button>
                                <button type="button" disabled={i === ai.actions.length - 1} onClick={() => moveAction(i, i + 1)} className="hover:text-slate-900 disabled:opacity-30">
                                  ↓ Move down
                                </button>
                                <button type="button" onClick={() => setAi({ actions: ai.actions.filter((_, j) => j !== i) })} className="hover:text-rose-600">
                                  Remove
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                    {!readOnly && (
                      <button type="button" onClick={() => setAi({ actions: [...ai.actions, { title: "", detail: "" }] })} className="no-print rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                        Add AI action
                      </button>
                    )}
                  </div>
                </div>
              ) : null}

              {ai.questions.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">AI questions we are working to win</p>
                  <div className="rp-table-wrap overflow-x-auto rounded-xl border border-slate-200">
                    <table className="rp-table w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                          <th className="px-4 py-2.5">Question asked to an AI assistant</th>
                          <th className="px-4 py-2.5">{basedOn ? short(basedOn) : "Now"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ai.questions.map((q) => (
                          <tr key={q.prompt} className="border-t border-slate-100">
                            <td className="px-4 py-2.5 text-slate-800">{q.prompt}</td>
                            <td className="px-4 py-2.5 text-slate-600">
                              {q.named ? <span className="font-semibold text-green-700">Named</span> : q.named === null ? "Checking this month" : `Not yet${q.competitors.length ? `; names ${q.competitors.join(", ")}` : ""}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </Page>
      )}

      <Page id="targets" kicker="Search targets" title={`Where we aim to be in Google by the end of ${name}`}>
        <div className="rp-table-wrap overflow-x-auto rounded-xl border border-slate-200">
          <table className="rp-table w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                <th className="px-4 py-2.5">Measure</th>
                <th className="px-4 py-2.5 text-right">{basedOn ? short(basedOn) : "Last month"}</th>
                <th className="px-4 py-2.5 text-right">{short(month)} target</th>
                <th className="px-4 py-2.5 text-right">Change</th>
              </tr>
            </thead>
            <tbody>
              {targets.map((t, i) => {
                const change = t.baseline !== null && t.target !== null ? t.target - t.baseline : null;
                return (
                  <tr key={t.key} className="border-t border-slate-100">
                    <td className="px-4 py-2.5 text-slate-800">{t.label}</td>
                    <td className="px-4 py-2.5 text-right text-slate-600">{fmt(t.baseline)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                      {readOnly ? (
                        fmt(t.target)
                      ) : (
                        <input
                          type="number"
                          inputMode="numeric"
                          value={t.target ?? ""}
                          onChange={(e) => {
                            const value = e.target.value === "" ? null : Number(e.target.value);
                            const next = [...targets];
                            next[i] = { ...t, target: value };
                            set({ targets: next });
                          }}
                          className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-right text-sm font-semibold focus:border-brand-olive focus:outline-none"
                        />
                      )}
                    </td>
                    <td className={`px-4 py-2.5 text-right text-xs font-semibold ${change === null ? "text-slate-400" : change >= 0 ? "text-green-700" : "text-rose-600"}`}>
                      {change === null ? "–" : `${change >= 0 ? "+" : ""}${change.toLocaleString("en-GB")}${t.baseline ? ` (${change >= 0 ? "+" : ""}${Math.round((change / t.baseline) * 100)}%)` : ""}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">Targets build on the growth of recent months{basedOn ? `, starting from the ${monthLabel(basedOn)} results` : ""}.</p>
      </Page>

      <Page id="priorities" kicker="Priorities" title="What we will do">
        <div className="space-y-3">
          {draft.priorities.map((p, i) => (
            <div
              key={i}
              draggable={!readOnly && dragArmed === i}
              onDragStart={(e) => {
                setDragFrom(i);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (dragFrom === null) return;
                e.preventDefault();
                if (dragOver !== i) setDragOver(i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom !== null && dragFrom !== i) movePriority(dragFrom, i);
                setDragFrom(null);
                setDragOver(null);
                setDragArmed(null);
              }}
              onDragEnd={() => {
                setDragFrom(null);
                setDragOver(null);
                setDragArmed(null);
              }}
              className={`rp-box flex gap-4 rounded-xl border bg-slate-50 p-4 ${dragOver === i && dragFrom !== i ? "border-brand-olive" : "border-slate-200"} ${dragFrom === i ? "opacity-50" : ""}`}
            >
              {!readOnly && (
                <span
                  onMouseDown={() => setDragArmed(i)}
                  onMouseUp={() => setDragArmed(null)}
                  title="Drag to reorder"
                  aria-hidden
                  className="no-print -ml-1 flex w-4 shrink-0 cursor-grab items-start justify-center pt-1.5 text-slate-400 hover:text-slate-700 active:cursor-grabbing"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                    <circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" />
                    <circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" />
                    <circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" />
                  </svg>
                </span>
              )}
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-brown text-sm font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-2">
                {readOnly ? (
                  <>
                    <p className="font-semibold text-slate-900">{p.title}</p>
                    <p className="text-sm leading-relaxed text-slate-700">{p.detail}</p>
                  </>
                ) : (
                  <>
                    <input value={p.title} placeholder="Priority" onChange={(e) => set({ priorities: draft.priorities.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} className={`${input} font-semibold`} />
                    <textarea value={p.detail} rows={2} placeholder="What we will do and why" onChange={(e) => set({ priorities: draft.priorities.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)) })} className={input} />
                    <div className="no-print flex items-center gap-4 text-xs font-semibold text-slate-500">
                      <button type="button" disabled={i === 0} onClick={() => movePriority(i, i - 1)} className="hover:text-slate-900 disabled:opacity-30">
                        ↑ Move up
                      </button>
                      <button type="button" disabled={i === draft.priorities.length - 1} onClick={() => movePriority(i, i + 1)} className="hover:text-slate-900 disabled:opacity-30">
                        ↓ Move down
                      </button>
                      <button type="button" onClick={() => set({ priorities: draft.priorities.filter((_, j) => j !== i) })} className="hover:text-rose-600">
                        Remove
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
          {!draft.priorities.length && readOnly && <p className="text-sm text-slate-500">–</p>}
          {!readOnly && (
            <button type="button" onClick={() => set({ priorities: [...draft.priorities, { title: "", detail: "" }] })} className="no-print rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              Add priority
            </button>
          )}
        </div>
      </Page>

      <Page id="deliverables" kicker="Deliverables" title={`What we will publish in ${name}`}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {DELIVERABLES.map((x) =>
            readOnly || typeof monthTargets?.[x.key] === "number" ? (
              <Stat key={x.key} value={fmt(countFor(x.key))} label={x.label} />
            ) : readOnly ? (
              <Stat key={x.key} value={fmt(draft.deliverables?.[x.key])} label={x.label} />
            ) : (
              <label key={x.key} className="rp-stat rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
                <input
                  type="number"
                  inputMode="numeric"
                  value={draft.deliverables?.[x.key] ?? ""}
                  onChange={(e) => set({ deliverables: { ...draft.deliverables, [x.key]: e.target.value === "" ? null : Number(e.target.value) } })}
                  className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xl font-bold text-slate-900 focus:border-brand-olive focus:outline-none"
                />
                <span className="mt-2 block text-xs leading-snug text-slate-500">{x.label}</span>
              </label>
            ),
          )}
        </div>
        {!readOnly && monthTargets && (
          <p className="no-print mt-2 text-xs text-slate-500">These numbers follow the {name} targets on the Articles tab.</p>
        )}
        {(articles.length > 0 || pending.length > 0) && (
          <div className="rp-table-wrap mt-5 overflow-x-auto rounded-xl border border-slate-200">
            <table className="rp-table w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Article</th>
                  <th className="px-4 py-2.5">Where</th>
                </tr>
              </thead>
              <tbody>
                {articles.map((a) => (
                  <tr key={a.id} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                      {a.scheduled_date ? new Date(`${a.scheduled_date.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "–"}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800">{a.title || "Untitled article"}</td>
                    <td className="px-4 py-2.5 text-slate-600">{articleKind({ content_type: a.content_type, platforms: a.platforms ?? [] }, false)}</td>
                  </tr>
                ))}
                {pending.map((x) => (
                  <tr key={`pending-${x.key}`} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">TBC</td>
                    <td className="px-4 py-2.5 italic text-slate-600">
                      {x.missing} {PENDING_LABEL[x.key][x.missing === 1 ? 0 : 1]} to be confirmed
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{PENDING_LABEL[x.key][2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Page>
    </div>
  );
}
