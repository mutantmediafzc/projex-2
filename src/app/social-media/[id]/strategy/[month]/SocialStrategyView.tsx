"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import {
  PLATFORM_NAMES,
  SOCIAL_DELIVERABLES,
  countDeliverables,
  emptyDeliverables,
  monthLabel,
  normalisePillars,
  shiftMonth,
  socialStrategyTitle,
  type SocialPillar,
  type SocialStrategyData,
  type SocialStrategyRow,
} from "@/lib/socialStrategy";
import LoadingBlock from "@/components/LoadingBlock";
import FocusCountries from "@/components/strategy/FocusCountries";

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("en-GB"));
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";
const numInput = "w-28 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-right text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

function Page({ kicker, title, children }: { kicker: string; title: string; children: React.ReactNode }) {
  return (
    <section className="report-page mb-5 rounded-2xl border border-slate-200 bg-white p-6">
      <p className="rp-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">{kicker}</p>
      <h2 className="rp-title mb-5 mt-1 text-xl font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

/** One month's social media strategy: focus, priorities, content pillars, targets per platform, and deliverables. */
export default function SocialStrategyView({ id, month }: { id: string; month: string }) {
  const [row, setRow] = useState<SocialStrategyRow | null>(null);
  const [clientName, setClientName] = useState("");
  const [listed, setListed] = useState<ReturnType<typeof countDeliverables> | null>(null);
  const [data, setData] = useState<SocialStrategyData | null>(null);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  // What was last saved, to show Saved / Save changes like the SEO & GEO strategy.
  const [savedSnapshot, setSavedSnapshot] = useState("");

  const load = useCallback(async () => {
    const [{ data: strategy }, { data: project }, { data: posts }] = await Promise.all([
      supabaseClient.from("social_strategies").select("*").eq("project_id", id).eq("month", `${month}-01`).maybeSingle(),
      supabaseClient.from("social_projects").select("name, calendar_name, company:companies(name)").eq("id", id).maybeSingle(),
      supabaseClient.from("social_posts").select("content_type").eq("project_id", id).gte("scheduled_date", `${month}-01`).lt("scheduled_date", `${shiftMonth(month, 1)}-01`),
    ]);
    const company = (Array.isArray(project?.company) ? project?.company[0] : project?.company) as { name?: string } | null;
    setClientName((project?.calendar_name as string | null)?.trim() || company?.name || (project?.name as string) || "Client");
    setListed(countDeliverables((posts ?? []) as { content_type: string | null }[]));
    if (!strategy) {
      setMissing(true);
      return;
    }
    const r = strategy as SocialStrategyRow;
    setRow(r);
    setTitle(r.title ?? "");
    const base: SocialStrategyData = { basedOn: null, focus: "", priorities: [], pillars: [], targets: [], deliverables: emptyDeliverables() };
    const loaded = Object.assign(base, r.data ?? {});
    const next = { ...loaded, pillars: normalisePillars(loaded.pillars) };
    setData(next);
    setSavedSnapshot(JSON.stringify({ title: r.title ?? "", data: next }));
  }, [id, month]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const [suggesting, setSuggesting] = useState(false);
  // Claude drafts pillars from the account's recent content; they replace the list in the editor, unsaved until Save.
  async function suggestPillars() {
    if (!data) return;
    setSuggesting(true);
    setNote(null);
    try {
      const { data: session } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/social-media/${id}/strategy-pillars`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
        body: JSON.stringify({ month }),
      });
      const body = (await res.json().catch(() => ({}))) as { pillars?: SocialPillar[]; error?: string };
      if (!res.ok || !body.pillars) throw new Error(body.error ?? "Could not suggest pillars");
      set("pillars", body.pillars);
      setNote("Pillars suggested. Edit them, then Save.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not suggest pillars");
    } finally {
      setSuggesting(false);
    }
  }

  async function save(status?: "draft" | "published") {
    if (!row || !data) return;
    setSaving(true);
    setNote(null);
    const { error } = await supabaseClient
      .from("social_strategies")
      .update({ title: title.trim() || socialStrategyTitle(clientName, month), data, ...(status ? { status } : {}), updated_at: new Date().toISOString() })
      .eq("id", row.id);
    setSaving(false);
    if (error) return setNote(error.message);
    if (status) setRow({ ...row, status });
    setSavedSnapshot(JSON.stringify({ title, data }));
    setNote(status === "published" ? "Published to the client portal." : status === "draft" ? "Unpublished." : "Saved.");
  }

  const set = <K extends keyof SocialStrategyData>(key: K, value: SocialStrategyData[K]) => setData((d) => (d ? { ...d, [key]: value } : d));

  if (missing) {
    return (
      <div className="px-4 pb-10 pt-4 sm:px-6 lg:px-8">
        <Link href={`/social-media/${id}?tab=analytics`} className="text-sm font-semibold text-brand-olive hover:underline">
          ← Strategy
        </Link>
        <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">There is no strategy for {monthLabel(month)} yet. Add it from the Strategy tab.</p>
      </div>
    );
  }
  if (!row || !data) return <LoadingBlock className="mx-auto mt-8 h-64 max-w-4xl" label="Loading strategy" />;

  const platforms = [...new Set(data.targets.map((t) => t.platform))];
  const dirty = JSON.stringify({ title, data }) !== savedSnapshot;
  function print() {
    const before = document.title;
    document.title = title || socialStrategyTitle(clientName, month);
    window.print();
    document.title = before;
  }

  return (
    <div className="report-root px-4 pb-10 pt-4 sm:px-6 lg:px-8 print:p-0">
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm 0; }
          html { font-size: 11.5px; }
          html, body { background: #FFFFFF !important; }
          body *:not(:has(.report-root)):not(.report-root):not(.report-root *) { display: none !important; }
          *:has(.report-root) { display: block !important; overflow: visible !important; height: auto !important; min-height: 0 !important; max-height: none !important; position: static !important; margin: 0 !important; padding: 0 !important; width: auto !important; background: transparent !important; }
          .report-root { padding: 0 12mm !important; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .report-page { margin: 0 0 5mm !important; padding: 6mm !important; border: 1px solid #ECEAE4 !important; border-radius: 8px !important; background: #FFFFFF !important; break-inside: auto; }
          .rp-title, .rp-kicker, h2, h3 { break-after: avoid; }
          input, textarea { border: 0 !important; padding: 0 !important; resize: none; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="no-print mb-3 flex items-center gap-2 text-sm">
        <Link href="/social-media" className="text-slate-500 hover:text-brand-olive">
          Social Media
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/social-media/${id}`} className="text-slate-500 hover:text-brand-olive">
          {clientName}
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/social-media/${id}?tab=analytics`} className="text-slate-500 hover:text-brand-olive">
          Strategy
        </Link>
      </div>
      <div className="no-print mb-4 rounded-2xl border border-slate-200 bg-white p-5">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={socialStrategyTitle(clientName, month)}
          aria-label="Strategy title"
          className="w-full rounded-lg border border-transparent px-1 py-1 text-xl font-semibold text-slate-900 hover:border-slate-200 focus:border-brand-olive focus:outline-none"
        />
        <p className="px-1 text-sm text-slate-500">
          {monthLabel(month)}
          {data.basedOn ? ` · drafted from the ${monthLabel(data.basedOn)} report` : ""}
          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${row.status === "published" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{row.status === "published" ? "Published to client" : "Draft"}</span>
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
            {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </button>
          <button type="button" disabled={saving} onClick={() => void save(row.status === "published" ? "draft" : "published")} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
            {row.status === "published" ? "Unpublish" : "Publish to client"}
          </button>
          <div className="flex-1" />
          <button type="button" onClick={print} className="rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90">
            Download PDF
          </button>
        </div>
        {note && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{note}</p>}
      </div>

      {/* Cover line for the PDF */}
      <div className="print-only mb-5 hidden">
        <h1 className="text-2xl font-semibold">{title || socialStrategyTitle(clientName, month)}</h1>
        <p className="text-sm text-slate-500">Prepared by Mutant Media for {clientName}</p>
      </div>

      <Page kicker={monthLabel(month)} title="Our focus this month">
        <textarea className={`${input} min-h-[72px]`} value={data.focus} onChange={(e) => set("focus", e.target.value)} placeholder="One sentence: what this month is about" />
      </Page>

      <Page kicker="Markets" title="Focused countries">
        <FocusCountries value={data.countries} onChange={(countries) => set("countries", countries)} />
      </Page>

      <Page kicker="Plan" title="Priorities">
        <div className="space-y-3">
          {data.priorities.map((p, i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-500">{i + 1}.</span>
                <input className={input} value={p.title} placeholder="Priority" onChange={(e) => set("priorities", data.priorities.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                <button type="button" onClick={() => set("priorities", data.priorities.filter((_, j) => j !== i))} className="no-print text-sm font-semibold text-slate-500 hover:text-rose-600">
                  Remove
                </button>
              </div>
              <textarea
                className={`${input} mt-2 min-h-[60px]`}
                value={p.detail}
                placeholder="What it means in practice"
                onChange={(e) => set("priorities", data.priorities.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)))}
              />
            </div>
          ))}
          <button type="button" onClick={() => set("priorities", [...data.priorities, { title: "", detail: "" }])} className="no-print text-sm font-semibold text-brand-olive hover:underline">
            + Add priority
          </button>
        </div>
      </Page>

      <Page kicker="Content" title="Content pillars">
        <div className="space-y-3">
          {data.pillars.map((p, i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-500">{i + 1}.</span>
                <input className={input} value={p.title} placeholder="Pillar, e.g. Behind the scenes" onChange={(e) => set("pillars", data.pillars.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                <button type="button" onClick={() => set("pillars", data.pillars.filter((_, j) => j !== i))} className="no-print text-sm font-semibold text-slate-500 hover:text-rose-600">
                  Remove
                </button>
              </div>
              <textarea
                className={`${input} mt-2 min-h-[60px]`}
                value={p.detail}
                placeholder="What posts under this pillar show"
                onChange={(e) => set("pillars", data.pillars.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)))}
              />
            </div>
          ))}
          <div className="no-print flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => set("pillars", [...data.pillars, { title: "", detail: "" }])} className="text-sm font-semibold text-brand-olive hover:underline">
              + Add pillar
            </button>
            <button type="button" disabled={suggesting} onClick={() => void suggestPillars()} className="text-sm font-semibold text-brand-olive hover:underline disabled:opacity-50">
              {suggesting ? "Suggesting…" : data.pillars.length ? "Suggest new pillars" : "Suggest pillars"}
            </button>
          </div>
        </div>
      </Page>


      <Page kicker="Targets" title="Targets per platform">
        {platforms.length === 0 ? (
          <p className="text-sm text-slate-500">No figures to set targets from yet. Targets are filled in when this strategy is drafted from a monthly report.</p>
        ) : (
          <div className="space-y-4">
            {platforms.map((platform) => (
              <div key={platform}>
                <p className="mb-2 text-sm font-semibold text-slate-900">{PLATFORM_NAMES[platform] ?? platform}</p>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  {data.targets
                    .filter((t) => t.platform === platform)
                    .map((t) => (
                      <div key={t.key} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2 last:border-b-0">
                        <span className="flex-1 text-sm text-slate-700">{t.label}</span>
                        <span className="w-32 text-right text-xs text-slate-500">from {fmt(t.baseline)}</span>
                        <input
                          type="number"
                          className={numInput}
                          value={t.target ?? ""}
                          onChange={(e) =>
                            set(
                              "targets",
                              data.targets.map((x) => (x.platform === t.platform && x.key === t.key ? { ...x, target: e.target.value === "" ? null : Number(e.target.value) } : x)),
                            )
                          }
                        />
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Page>

      <Page kicker="Deliverables" title="Content to publish">
        <div className="overflow-hidden rounded-xl border border-slate-200">
          {SOCIAL_DELIVERABLES.map((d) => (
            <div key={d.key} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2 last:border-b-0">
              <span className="flex-1 text-sm text-slate-700">{d.label}</span>
              <span className="w-40 text-right text-xs text-slate-500">{listed ? `${listed[d.key] ?? 0} on the calendar` : ""}</span>
              <input
                type="number"
                className={numInput}
                value={data.deliverables[d.key] ?? ""}
                onChange={(e) => set("deliverables", { ...data.deliverables, [d.key]: e.target.value === "" ? null : Number(e.target.value) })}
              />
            </div>
          ))}
        </div>
      </Page>
    </div>
  );
}
