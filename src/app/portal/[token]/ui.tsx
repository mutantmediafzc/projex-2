"use client";

/**
 * Pieces every portal section shares, so Social Media, SEO & GEO, Email & WhatsApp, Performance Marketing and
 * Website Development look and load the same: the title with tabs, cards, figures, lists and placeholders.
 */
export { Card, Head, Kpi, Spark, Columns, Table, Stat, Note, Trend, compactNum } from "./seo/SeoReport";

export const monthName = (m: string, year = true) => new Date(`${m.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-GB", year ? { month: "long", year: "numeric" } : { month: "short" });
export const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
export const exact = (n: number | null | undefined, digits = 0) => (n == null || Number.isNaN(n) ? "–" : n.toLocaleString("en-GB", { maximumFractionDigits: digits }));
export const thisMonthLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** The section title on the left (desktop) and its tabs on the right, as lime and white pills. */
export function SectionHeader<T extends string>({ title, subtitle, tabs, active, onTab, badge }: { title: string; subtitle: React.ReactNode; tabs: { key: T; label: string }[]; active: T; onTab: (t: T) => void; badge?: { tab: T; count: number } }) {
  return (
    <div className="flex flex-col gap-4 print:hidden md:flex-row md:items-end md:justify-between">
      <div className="hidden min-w-0 md:block">
        <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.04em]">{title}</h1>
        <p className="mt-2 text-[15px] text-[#6B6A65]">{subtitle}</p>
      </div>
      {tabs.length > 1 && (
        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0" aria-label={title}>
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => onTab(t.key)}
              aria-current={active === t.key ? "page" : undefined}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors ${active === t.key ? "bg-[color:var(--g-d4f26a)] text-[#111111]" : "border border-[#ECEAE4] bg-white text-[#111111] hover:bg-[#F7F6F3]"}`}
            >
              {t.label}
              {badge && badge.tab === t.key && badge.count > 0 && (
                <span className={`rounded-full px-1.5 text-[11px] font-semibold ${active === t.key ? "bg-[#111111] text-white" : "bg-[color:var(--g-d4f26a)]"}`}>{badge.count}</span>
              )}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Pills to switch between the client's calendars or projects when there is more than one. */
export function PickerPills({ items, value, onChange }: { items: { id: string; name: string }[]; value: string; onChange: (id: string) => void }) {
  if (items.length < 2) return null;
  return (
    <div className="mt-4 flex gap-2 overflow-x-auto [scrollbar-width:none] print:hidden">
      {items.map((c) => (
        <button key={c.id} type="button" onClick={() => onChange(c.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${c.id === value ? "bg-[#111111] text-white" : "bg-[#F4F3EF] text-[#3A3A36]"}`}>
          {c.name}
        </button>
      ))}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <section className="rounded-[24px] border border-[#ECEAE4] bg-white p-4 py-12 text-center text-[14px] text-[#6B6A65] md:p-6 md:py-12">{text}</section>;
}

/** The Home loading look: soft white blocks with a hairline that pulse. */
export function Placeholder({ cards = 4, block = true }: { cards?: number; block?: boolean }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="h-[140px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />
        ))}
      </div>
      {block && <div className="h-[260px] animate-pulse rounded-[24px] border border-[#ECEAE4] bg-white/60" />}
    </div>
  );
}

export function MonthPills({ months, value, onChange }: { months: string[]; value: string; onChange: (m: string) => void }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      {months.map((m) => (
        <button key={m} type="button" onClick={() => onChange(m)} className={`h-10 shrink-0 rounded-full px-4 text-sm font-medium ${m === value ? "bg-[#111111] text-white" : "border border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}>
          {monthName(m)}
        </button>
      ))}
    </div>
  );
}

/** ‹ December 2026 › in a white pill. */
export function MonthStepper({ month, onChange, max }: { month: string; onChange: (m: string) => void; max?: string }) {
  return (
    <div className="flex h-11 w-fit items-center gap-1 rounded-full border border-[#ECEAE4] bg-white p-1">
      <button type="button" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Previous month" className="flex h-9 w-9 items-center justify-center rounded-full text-[#55544F] hover:bg-[#F4F3EF]">
        ‹
      </button>
      <span className="min-w-[130px] text-center text-sm font-semibold">{monthName(month)}</span>
      <button type="button" onClick={() => onChange(shiftMonth(month, 1))} disabled={!!max && month >= max} aria-label="Next month" className="flex h-9 w-9 items-center justify-center rounded-full text-[#55544F] hover:bg-[#F4F3EF] disabled:opacity-30">
        ›
      </button>
    </div>
  );
}

export function Chevron() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#ECEAE4] text-[#6B6A65] transition-colors group-hover:bg-[#111111] group-hover:text-white" aria-hidden>
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m9 6 6 6-6 6" />
      </svg>
    </span>
  );
}

/** "All reports" on the left and Download PDF on the right, above a full report or plan. */
export function BackBar({ label, onBack, pdf = true }: { label: string; onBack: () => void; pdf?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <button type="button" onClick={onBack} className="flex h-10 items-center gap-2 rounded-full border border-[#ECEAE4] bg-white pl-3 pr-4 text-sm font-medium hover:bg-[#F7F6F3]">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m15 5-7 7 7 7" />
        </svg>
        {label}
      </button>
      <div className="flex-1" />
      {pdf && (
        <button type="button" onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-full bg-[#111111] px-5 text-sm font-medium text-white hover:opacity-90">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
          </svg>
          Download PDF
        </button>
      )}
    </div>
  );
}

/** A list row card that opens a report or plan: title with Latest, a subtitle, and whatever sits below. */
export function ListCard({ title, latest, subtitle, onOpen, index, children }: { title: string; latest?: boolean; subtitle?: string; onOpen: () => void; index: number; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="portal-rise group block w-full rounded-[26px] border border-[#ECEAE4] bg-white p-4 text-left transition-shadow hover:shadow-[0_10px_32px_rgba(17,17,17,0.07)] md:p-6"
      style={{ "--rise-delay": `${index * 70}ms` } as React.CSSProperties}
    >
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] md:text-[19px]">
            {title}
            {latest && <span className="rounded-md bg-[color:var(--g-d4f26a)] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">Latest</span>}
          </p>
          {subtitle && <p className="mt-0.5 text-[13px] text-[#8F8D87]">{subtitle}</p>}
        </div>
        <Chevron />
      </div>
      {children && <div className="mt-4">{children}</div>}
    </button>
  );
}

/** The tab body: floats up when it changes. */
export function TabBody({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div data-tab={id} className="portal-rise mt-5" style={{ "--rise-delay": "60ms" } as React.CSSProperties}>
      {children}
    </div>
  );
}

export const PERIODS = [
  { id: "1", label: "24 hours", days: 1 },
  { id: "7", label: "7 days", days: 7 },
  { id: "30", label: "30 days", days: 30 },
  { id: "91", label: "3 months", days: 91 },
  { id: "182", label: "6 months", days: 182 },
  { id: "365", label: "12 months", days: 365 },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

/** 24 hours, 7 days, 30 days, 3, 6 and 12 months as pills; the chosen one in lime. */
export function PeriodPills({ value, onChange }: { value: PeriodId; onChange: (id: PeriodId) => void }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      {PERIODS.map((p) => (
        <button key={p.id} type="button" onClick={() => onChange(p.id)} className={`h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors ${p.id === value ? "bg-[#111111] text-white" : "border border-[#ECEAE4] bg-white hover:bg-[#F7F6F3]"}`}>
          {p.label}
        </button>
      ))}
    </div>
  );
}

/** The day `n - 1` days before today in Dubai, and today: the last n days. */
export function lastDaysDubai(n: number) {
  const today = new Date(Date.now() + 4 * 3_600_000);
  const from = new Date(today.getTime() - (n - 1) * 86_400_000);
  return { from: from.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) };
}
export const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The portal's bar fill: a thin lime-to-green gradient. */
export const BAR_FILL = "bg-gradient-to-r from-[color:var(--g-c9e66b)] to-[color:var(--g-8db33a)]";

/** A ranked list as bars: the label on the left, a thin bar, the figure on the right. */
export function BarRows({ rows, head }: { rows: { label: string; value: number; shown?: string }[]; head?: [string, string] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div>
      {head && (
        <div className="mb-2 flex justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">
          <span>{head[0]}</span>
          <span>{head[1]}</span>
        </div>
      )}
      <ul className="grid grid-cols-[minmax(5.5rem,max-content)_1fr_auto] items-center gap-x-4 gap-y-3.5">
        {rows.map((r) => (
          <li key={r.label} className="contents">
            <span className="truncate text-[14px]" title={r.label}>
              {r.label}
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-[#EFEDE8]">
              <span className={`portal-grow block h-full rounded-full ${BAR_FILL}`} style={{ width: `${r.value > 0 ? Math.max(3, (r.value / max) * 100) : 0}%` }} />
            </span>
            <span className="min-w-[2.5rem] text-right text-[14px] font-semibold tabular-nums">{r.shown ?? Math.round(r.value).toLocaleString("en-GB")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
