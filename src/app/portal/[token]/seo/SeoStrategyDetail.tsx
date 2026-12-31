"use client";

import { useEffect, useState } from "react";
import type { StrategyData } from "@/lib/seoStrategy";
import { FocusCountriesOnLight } from "@/components/strategy/FocusCountries";
import { shareFetch } from "@/lib/shareFetch";
import Odometer from "../Odometer";
import { Card, Head } from "./SeoReport";

const monthName = (m: string, year = true) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", year ? { month: "long", year: "numeric" } : { month: "short" });
const exact = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("en-GB"));

function Empty({ text }: { text: string }) {
  return <Card className="py-12 text-center text-[14px] text-[#6B6A65]">{text}</Card>;
}

function Placeholder() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[140px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        ))}
      </div>
      <div className="h-[260px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
    </div>
  );
}

type StrategyPayload = {
  strategy: { month: string; title: string | null; data: StrategyData };
  clientName: string;
  articles: { id: string; title: string | null; scheduled_date: string | null; content_type: string | null; status: string }[];
};

export const DELIVERABLES: { key: keyof StrategyData["deliverables"]; label: string }[] = [
  { key: "on_page", label: "Website articles" },
  { key: "pr", label: "News releases" },
  { key: "linkedin", label: "LinkedIn articles" },
  { key: "gmb", label: "Google Business posts" },
];
export const CHIP: Record<string, string> = { on_page: "website articles", pr: "news releases", linkedin: "LinkedIn articles", gmb: "Google Business posts" };
const ARTICLE_STATUS: Record<string, { label: string; cls: string }> = {
  live: { label: "Live", cls: "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" },
  scheduled: { label: "Scheduled", cls: "bg-[#E8EDFD] text-[#2F5BD3]" },
  client_approval: { label: "Needs you", cls: "bg-[color:var(--g-d4f26a)] text-[#111111]" },
};

/** One published SEO & GEO strategy as the client sees it (also Cream's PDF of it). */
export default function SeoStrategyDetail({ shareToken, month, onBack }: { shareToken: string; month: string; onBack: () => void }) {
  const [state, setState] = useState<{ data: StrategyPayload | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    shareFetch(`/api/share/calendar/${encodeURIComponent(shareToken)}/strategy?month=${month}`)
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState(ok ? { data: body as StrategyPayload, error: null } : { data: null, error: (body as { error?: string }).error ?? "This strategy isn't available." }))
      .catch(() => alive && setState({ data: null, error: "This strategy isn't available." }));
    return () => {
      alive = false;
    };
  }, [shareToken, month]);

  const back = (
    <button type="button" onClick={onBack} className="flex h-10 w-fit items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3] print:hidden">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 5-7 7 7 7" />
      </svg>
      All strategies
    </button>
  );
  if (state.error)
    return (
      <div className="space-y-4">
        {back}
        <Empty text={state.error} />
      </div>
    );
  if (!state.data)
    return (
      <div className="space-y-4">
        {back}
        <Placeholder />
      </div>
    );
  const s = state.data.strategy;
  const d = s.data;
  const made = DELIVERABLES.filter((x) => (d.deliverables?.[x.key] ?? 0) > 0);
  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        {back}
        <div className="flex-1" />
        <button type="button" onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:opacity-90 print:hidden">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
          </svg>
          Download PDF
        </button>
      </div>

      {/* Same order as the strategy in Cream: focus, focused countries, AI, targets, priorities, deliverables. */}
      <Card className="bg-[#141413] text-white [border-color:#141413]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-d4f26a)]">{monthName(month)} · Focus</p>
        <h1 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">{s.title || `${state.data.clientName} ${monthName(month)} SEO & GEO Strategy`}</h1>
        {d.focus && <p className="mt-3 text-[15px] leading-relaxed text-white/75">{d.focus}</p>}
      </Card>

      {(d.countries?.priority?.length ?? 0) + (d.countries?.secondary?.length ?? 0) > 0 && (
        <Card>
          <Head kicker="Markets" title="Focused countries" />
          <FocusCountriesOnLight value={d.countries} />
        </Card>
      )}

      {d.ai && (d.ai.targets.length > 0 || d.ai.questions.length > 0 || d.ai.actions.length > 0) && (
        <Card>
          <Head kicker="AI search" title="Getting named by AI assistants" />
          {d.ai.targets.length > 0 && (
            <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
              {d.ai.targets.map((t) => (
                <div key={t.key} className="rounded-[18px] bg-[#F7F6F3] p-4">
                  <p className="text-[24px] font-semibold leading-none tracking-[-0.03em]">
                    {t.target == null ? "–" : exact(t.target)}
                    {t.outOf ? <span className="text-[14px] font-normal text-[#8F8D87]"> / {t.outOf}</span> : null}
                  </p>
                  <p className="mt-1.5 text-[12px] leading-snug text-[#6B6A65]">{t.label}</p>
                  {t.baseline != null && <p className="mt-0.5 text-[11px] text-[#9A9893]">From {exact(t.baseline)}</p>}
                </div>
              ))}
            </div>
          )}
          <div className="grid gap-5 lg:grid-cols-2">
            {d.ai.questions.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">Questions we track in AI assistants</p>
                <div className="divide-y divide-[#F1F0EC]">
                  {d.ai.questions.map((q, i) => (
                    <div key={i} className="flex items-start justify-between gap-4 py-2.5">
                      <p className="text-[14px] leading-snug">{q.prompt}</p>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${q.named ? "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" : "bg-[#FDF0E3] text-[#B4600F]"}`}>{q.named ? "Named" : "Not yet"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {d.ai.actions.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">What we&apos;ll do</p>
                <ol className="space-y-3">
                  {d.ai.actions.map((a, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[color:var(--g-d4f26a)] text-[12px] font-semibold">{i + 1}</span>
                      <div>
                        <p className="text-[14px] font-semibold leading-snug">{a.title}</p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-[#6B6A65]">{a.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </Card>
      )}

      {(d.targets?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Targets for {monthName(month)}</h3>
          <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3">
            {d.targets.map((t) => (
              <div key={t.key} className="rounded-[22px] border border-[#ECEAE4] bg-white px-5 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2F4AA8]">{t.label}</p>
                <p className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.035em]">{t.target == null ? "–" : <Odometer value={exact(t.target)} />}</p>
                <p className="mt-1.5 text-[12px] text-[#8F8D87]">{t.baseline == null ? "Target" : `From ${exact(t.baseline)} last month`}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {(d.priorities?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Priorities</h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.priorities.map((p, i) => (
              <Card key={i}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[color:var(--g-d4f26a)] text-sm font-semibold">{i + 1}</span>
                <p className="mt-3 text-[16px] font-semibold leading-snug">{p.title}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[#55544F]">{p.detail}</p>
              </Card>
            ))}
          </div>
        </section>
      )}

      <Card>
        <Head title="What we'll publish" sub={`Planned for ${monthName(month)}`} />
        {made.length ? (
          <div className="grid grid-cols-2 gap-3">
            {made.map((x) => (
              <div key={x.key} className="rounded-2xl bg-[#F7F6F3] px-4 py-3">
                <p className="text-[26px] font-semibold leading-none tracking-[-0.03em]">
                  <Odometer value={String(d.deliverables[x.key])} />
                </p>
                <p className="mt-1 text-[13px] text-[#6B6A65]">{x.label}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[14px] text-[#6B6A65]">To be confirmed.</p>
        )}
      </Card>

      {state.data.articles.length > 0 && (
        <Card>
          <Head title={`Articles and news releases for ${monthName(month)}`} />
          <div className="divide-y divide-[#F1F0EC]">
            {state.data.articles.map((a) => {
              const st = ARTICLE_STATUS[a.status] ?? { label: "In progress", cls: "bg-[#F1F0EC] text-[#55544F]" };
              return (
                <div key={a.id} className="flex items-center gap-4 py-3">
                  <span className="w-16 shrink-0 text-[12px] text-[#8F8D87]">{a.scheduled_date ? new Date(`${a.scheduled_date.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "–"}</span>
                  <p className="min-w-0 flex-1 text-[14px] font-medium leading-snug">{a.title || "Untitled"}</p>
                  <span className="hidden shrink-0 text-[12px] text-[#8F8D87] sm:inline">{a.content_type === "press_release" ? "PR" : "Article"}</span>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
