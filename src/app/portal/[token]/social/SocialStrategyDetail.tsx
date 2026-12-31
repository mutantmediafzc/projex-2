"use client";

import type { SocialStrategyItem } from "@/app/api/portal/[token]/social/route";
import { SOCIAL_DELIVERABLES, normalisePillars } from "@/lib/socialStrategy";
import { FocusCountriesOnLight } from "@/components/strategy/FocusCountries";
import Odometer from "../Odometer";

const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn" };
const monthName = (m: string, year = true) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", year ? { month: "long", year: "numeric" } : { month: "short" });
const compact = (v: number | null | undefined) =>
  v == null ? "–" : Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}K` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}K` : Math.round(v).toLocaleString("en-GB");

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <article className={`min-w-0 rounded-[24px] border border-[#ECEAE4] p-4 md:p-6 ${/\bbg-/.test(className) ? "" : "bg-white"} ${className}`}>{children}</article>;
}

function BackPill({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="flex h-10 w-fit items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3] print:hidden">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m15 5-7 7 7 7" />
      </svg>
      {label}
    </button>
  );
}

/** One published social media strategy as the client sees it (also Cream's PDF of it). */
export default function SocialStrategyDetail({ s, onBack }: { s: SocialStrategyItem; onBack: () => void }) {
  const d = s.data;
  const deliverables = SOCIAL_DELIVERABLES.filter((x) => (d.deliverables?.[x.key] ?? 0) > 0);
  return (
    <div className="space-y-4 md:space-y-5">
      <BackPill onClick={onBack} label="All strategies" />
      {/* Same order as the strategy in Cream: focus, focused countries, priorities, content pillars, targets, deliverables. */}
      <Card className="bg-[#141413] text-white">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-d4f26a)]">{monthName(s.month)} · Focus</p>
        <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">{s.title || "This month's plan"}</h2>
        {d.focus && <p className="mt-3 text-[15px] leading-relaxed text-white/75">{d.focus}</p>}
        {normalisePillars(d.pillars).length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2">
            {normalisePillars(d.pillars).map((p) => (
              <span key={p.title} className="rounded-full bg-white/10 px-3 py-1.5 text-[13px]">
                {p.title}
              </span>
            ))}
          </div>
        )}
      </Card>

      {(d.countries?.priority?.length ?? 0) + (d.countries?.secondary?.length ?? 0) > 0 && (
        <Card>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Markets</p>
          <h3 className="mb-4 mt-1 text-lg font-semibold tracking-[-0.02em]">Focused countries</h3>
          <FocusCountriesOnLight value={d.countries} />
        </Card>
      )}

      {(d.priorities?.length ?? 0) > 0 && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Priorities</h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.priorities.map((p, i) => (
              <Card key={p.title}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[color:var(--g-d4f26a)] text-sm font-semibold">{i + 1}</span>
                <p className="mt-3 text-[16px] font-semibold leading-snug">{p.title}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[#55544F]">{p.detail}</p>
              </Card>
            ))}
          </div>
        </section>
      )}

      {normalisePillars(d.pillars).some((p) => p.detail) && (
        <section>
          <h3 className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8F8D87]">Content pillars</h3>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {normalisePillars(d.pillars).map((p) => (
              <Card key={p.title}>
                <span className="inline-block h-2 w-8 rounded-full bg-[color:var(--g-d4f26a)]" />
                <p className="mt-3 text-[16px] font-semibold leading-snug">{p.title}</p>
                {p.detail && <p className="mt-1.5 text-[14px] leading-relaxed text-[#55544F]">{p.detail}</p>}
              </Card>
            ))}
          </div>
        </section>
      )}

      {(d.targets?.length ?? 0) > 0 && (
        <Card>
          <h3 className="text-lg font-semibold tracking-[-0.02em]">Targets</h3>
          <p className="text-[13px] text-[#6B6A65]">Where we&apos;re aiming by the end of {monthName(s.month)}</p>
          <div className="mt-4 space-y-4">
            {d.targets.map((t) => {
              const progress = t.baseline != null && t.target ? Math.min(100, Math.round((t.baseline / t.target) * 100)) : 0;
              return (
                <div key={`${t.platform}:${t.key}`}>
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span>
                      <span className="font-medium">{PLATFORM[t.platform] ?? t.platform}</span> <span className="text-[#6B6A65]">· {t.label}</span>
                    </span>
                    <span className="shrink-0 text-[13px] text-[#6B6A65]">
                      {compact(t.baseline)} → <b className="font-semibold text-[#111111]">{compact(t.target)}</b>
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
                    <div className="portal-grow h-full rounded-full bg-gradient-to-r from-[color:var(--g-c9e66b)] to-[color:var(--g-8db33a)]" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[12px] text-[#9A9893]">The bar shows where we started against the target.</p>
        </Card>
      )}

      <Card>
        <h3 className="text-lg font-semibold tracking-[-0.02em]">What we&apos;ll make</h3>
        <p className="text-[13px] text-[#6B6A65]">Content planned for {monthName(s.month)}</p>
        {deliverables.length ? (
          <div className="mt-4 grid grid-cols-2 gap-3">
            {deliverables.map((x) => (
              <div key={x.key} className="rounded-2xl bg-[#F7F6F3] px-4 py-3">
                <p className="text-[26px] font-semibold leading-none tracking-[-0.03em]">
                  <Odometer value={String(d.deliverables[x.key])} />
                </p>
                <p className="mt-1 text-[13px] text-[#6B6A65]">{x.label}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-[14px] text-[#6B6A65]">To be confirmed.</p>
        )}
      </Card>
    </div>
  );
}

