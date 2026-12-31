"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SharedCalendarView } from "@/app/social-media/view/[token]/SharedCalendarView";
import type { EmailMetrics, EmailPlanItem, EmailReportItem } from "@/app/api/portal/[token]/email/route";
import { usePortal } from "../portalData";
import { BackBar, Card, Columns, Empty, Head, Kpi, ListCard, MonthPills, PickerPills, Placeholder, SectionHeader, Stat, Table, TabBody, exact, monthName, shiftMonth } from "../ui";

type Tab = "campaigns" | "analytics" | "strategy" | "reports";
const TABS: { key: Tab; label: string }[] = [
  { key: "campaigns", label: "Campaigns" },
  { key: "analytics", label: "Analytics" },
  { key: "strategy", label: "Strategy" },
  { key: "reports", label: "Reports" },
];

type MetricKey = keyof EmailMetrics;
// Every figure the team records on a monthly Email & WhatsApp report, in the order the report shows them.
const METRICS: { key: MetricKey; label: string; tone: "blue" | "purple" | "teal" | "amber"; rate?: boolean; lowerIsBetter?: boolean }[] = [
  { key: "emails_sent", label: "Emails sent", tone: "blue" },
  { key: "open_rate", label: "Open rate", tone: "purple", rate: true },
  { key: "click_rate", label: "Click rate", tone: "teal", rate: true },
  { key: "whatsapp_sent", label: "WhatsApp sent", tone: "blue" },
  { key: "whatsapp_read_rate", label: "WhatsApp read rate", tone: "purple", rate: true },
  { key: "replies", label: "Replies", tone: "teal" },
  { key: "leads", label: "Leads", tone: "amber" },
  { key: "unsubscribes", label: "Unsubscribes", tone: "amber", lowerIsBetter: true },
];
const LIST_METRICS: MetricKey[] = ["emails_sent", "open_rate", "whatsapp_sent", "leads"];
const fmt = (key: MetricKey, v: number | null | undefined) => (v == null ? "–" : METRICS.find((m) => m.key === key)?.rate ? `${exact(v, 1)}%` : exact(v));
const has = (m: EmailMetrics, key: MetricKey) => m[key] != null;

function useEmail<T>(token: string, calendar: string, view: string) {
  const key = `${calendar}:${view}`;
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  useEffect(() => {
    let alive = true;
    fetch(`/api/portal/${encodeURIComponent(token)}/email?calendar=${calendar}&view=${view}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState({ key, data: ok ? (body as T) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load this.") }))
      .catch(() => alive && setState({ key, data: null, error: "Couldn't load this." }));
    return () => {
      alive = false;
    };
  }, [token, calendar, view, key]);
  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: !current };
}

export default function PortalEmailPage() {
  return (
    <Suspense>
      <EmailSection />
    </Suspense>
  );
}

/** Email & WhatsApp: the campaigns (to review and approve), Analytics, Strategy and Reports. */
function EmailSection() {
  const { token, data } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const calendars = (data?.calendars ?? []).filter((c) => c.service === "email");
  const picked = calendars.find((c) => c.id === params.get("calendar")) ?? calendars[0];
  const asked = params.get("tab");
  const tab: Tab = params.get("open") ? "campaigns" : asked === "analytics" || asked === "strategy" || asked === "reports" ? asked : "campaigns";

  const go = (next: { tab?: Tab; calendar?: string }) => {
    const q = new URLSearchParams();
    q.set("calendar", next.calendar ?? picked?.id ?? "");
    const t = next.tab ?? tab;
    if (t !== "campaigns") q.set("tab", t);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  if (!picked) return <div className="px-4 py-4 md:px-6 lg:px-8"><Empty text="No Email & WhatsApp campaigns yet." /></div>;

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader
        title="Email & WhatsApp"
        subtitle={
          picked.waiting > 0 ? (
            <>
              <b className="font-semibold text-[#111111]">
                {picked.waiting} {picked.waiting === 1 ? "campaign is" : "campaigns are"}
              </b>{" "}
              waiting for your approval.
            </>
          ) : (
            "Your campaigns, how they're performing, the plan and your monthly reports."
          )
        }
        tabs={TABS}
        active={tab}
        onTab={(t) => go({ tab: t })}
        badge={{ tab: "campaigns", count: picked.waiting }}
      />
      <PickerPills items={calendars} value={picked.id} onChange={(id) => go({ calendar: id })} />

      <TabBody id={`${picked.id}:${tab}`}>
        {tab === "campaigns" && (
          <div className="-mx-4 md:-mx-6 lg:-mx-8 [&_main]:pt-4">
            <SharedCalendarView key={`${picked.token}:${params.get("open") ?? ""}`} token={picked.token} embedded gridOnly link={`?${params.toString()}`} />
          </div>
        )}
        {tab === "analytics" && <Analytics token={token} calendar={picked.id} />}
        {tab === "strategy" && <Strategy token={token} calendar={picked.id} />}
        {tab === "reports" && <Reports token={token} calendar={picked.id} />}
      </TabBody>
    </div>
  );
}

/** Six months of one metric ending at `month`, from the monthly reports. */
const series = (items: EmailReportItem[], month: string, key: MetricKey) =>
  Array.from({ length: 6 }, (_, i) => {
    const m = shiftMonth(month, i - 5);
    return { month: m, v: items.find((r) => r.month === m)?.metrics[key] ?? null };
  });

function Analytics({ token, calendar }: { token: string; calendar: string }) {
  const { data, error, loading } = useEmail<{ items: EmailReportItem[] }>(token, calendar, "reports");
  const [chosen, setChosen] = useState<string | null>(null);
  if (loading) return <Placeholder cards={8} />;
  if (error) return <Empty text={error} />;
  const items = data?.items ?? [];
  if (!items.length) return <Empty text="Figures appear here once the first monthly report is in." />;
  const month = chosen && items.some((r) => r.month === chosen) ? chosen : items[0].month;
  const now = items.find((r) => r.month === month)!;
  const before = items.find((r) => r.month === shiftMonth(month, -1));
  const shown = METRICS.filter((m) => has(now.metrics, m.key) || (before && has(before.metrics, m.key)));
  return (
    <div className="space-y-4">
      <MonthPills months={items.map((r) => r.month)} value={month} onChange={setChosen} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {shown.map((m, i) => (
          <div key={m.key} className="portal-rise" style={{ "--rise-delay": `${Math.floor(i / 4) * 90}ms` } as React.CSSProperties}>
            <Kpi
              compact
              label={m.label}
              tone={m.tone}
              now={now.metrics[m.key]}
              before={before?.metrics[m.key]}
              shown={fmt(m.key, now.metrics[m.key])}
              prev={monthName(shiftMonth(month, -1))}
              lowerIsBetter={m.lowerIsBetter}
              spark={series(items, month, m.key).map((p) => p.v)}
            />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Columns points={series(items, month, has(now.metrics, "emails_sent") ? "emails_sent" : "whatsapp_sent")} month={month} title={has(now.metrics, "emails_sent") ? "Emails sent" : "WhatsApp sent"} sub="The last six months" />
        <Columns points={series(items, month, "leads")} month={month} title="Leads" sub="The last six months" />
      </div>
    </div>
  );
}

function Reports({ token, calendar }: { token: string; calendar: string }) {
  const { data, error, loading } = useEmail<{ items: EmailReportItem[] }>(token, calendar, "reports");
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <Placeholder cards={4} />;
  if (error) return <Empty text={error} />;
  const items = data?.items ?? [];
  if (!items.length) return <Empty text="Your monthly reports will appear here." />;
  const report = items.find((r) => r.month === open);
  if (report) return <EmailReport report={report} before={items.find((r) => r.month === shiftMonth(report.month, -1))} items={items} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-4">
      {items.map((r, i) => {
        const before = items.find((x) => x.month === shiftMonth(r.month, -1));
        const channels = [has(r.metrics, "emails_sent") && "Email", has(r.metrics, "whatsapp_sent") && "WhatsApp"].filter(Boolean).join(", ");
        return (
          <ListCard key={r.month} index={i} title={`${monthName(r.month)} Report`} latest={i === 0} subtitle={channels || undefined} onOpen={() => setOpen(r.month)}>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {METRICS.filter((m) => LIST_METRICS.includes(m.key)).map((m) => (
                <Kpi
                  key={m.key}
                  compact
                  label={m.label}
                  tone={m.tone}
                  now={r.metrics[m.key]}
                  before={before?.metrics[m.key]}
                  shown={m.rate ? fmt(m.key, r.metrics[m.key]) : undefined}
                  prev={monthName(shiftMonth(r.month, -1), false)}
                  spark={series(items, r.month, m.key).map((p) => p.v)}
                />
              ))}
            </div>
          </ListCard>
        );
      })}
    </div>
  );
}

/** One month's report: every figure recorded, the campaigns sent, the team's notes. */
function EmailReport({ report, before, items, onBack }: { report: EmailReportItem; before?: EmailReportItem; items: EmailReportItem[]; onBack: () => void }) {
  const prev = monthName(shiftMonth(report.month, -1));
  const shown = METRICS.filter((m) => has(report.metrics, m.key));
  const sent = report.campaigns.length;
  return (
    <div className="space-y-4">
      <BackBar label="All reports" onBack={onBack} />
      <Card className="bg-[#141413] text-white">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">Email & WhatsApp report</p>
        <h2 className="mt-1 text-[28px] font-semibold tracking-[-0.03em] md:text-[34px]">{monthName(report.month)}</h2>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat dark value={exact(sent)} label={sent === 1 ? "Campaign sent" : "Campaigns sent"} />
          <Stat dark value={fmt("open_rate", report.metrics.open_rate)} label="Open rate" />
          <Stat dark value={fmt("click_rate", report.metrics.click_rate)} label="Click rate" />
          <Stat dark value={fmt("leads", report.metrics.leads)} label="Leads" />
        </div>
      </Card>
      {shown.length > 0 && (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {shown.map((m) => (
            <Kpi key={m.key} label={m.label} tone={m.tone} now={report.metrics[m.key]} before={before?.metrics[m.key]} shown={fmt(m.key, report.metrics[m.key])} prev={prev} lowerIsBetter={m.lowerIsBetter} spark={series(items, report.month, m.key).map((p) => p.v)} />
          ))}
        </div>
      )}
      <Card>
        <Head kicker="This month" title="At a glance" sub={`Each figure against ${prev}`} />
        <Table
          head={["Figure", prev, monthName(report.month), "Change"]}
          align={["l", "r", "r", "r"]}
          rows={METRICS.filter((m) => has(report.metrics, m.key) || (before && has(before.metrics, m.key))).map((m) => {
            const n = report.metrics[m.key];
            const b = before?.metrics[m.key];
            const diff = n != null && b != null ? n - b : null;
            const good = diff == null ? null : m.lowerIsBetter ? diff <= 0 : diff >= 0;
            return [
              m.label,
              <span key="b" className="text-[#8F8D87]">{fmt(m.key, b)}</span>,
              <b key="n" className="font-semibold">{fmt(m.key, n)}</b>,
              diff == null || diff === 0 ? (
                <span key="c" className="text-[#9A9893]">{diff === 0 ? "Same" : "–"}</span>
              ) : (
                <span key="c" className={`text-[12px] font-semibold ${good ? "text-[color:var(--g-8db33a)]" : "text-[#B3261E]"}`}>
                  {diff > 0 ? "+" : "−"}
                  {m.rate ? `${exact(Math.abs(diff), 1)} pts` : exact(Math.abs(diff))}
                </span>
              ),
            ];
          })}
        />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Columns points={series(items, report.month, has(report.metrics, "emails_sent") ? "emails_sent" : "whatsapp_sent")} month={report.month} title={has(report.metrics, "emails_sent") ? "Emails sent" : "WhatsApp sent"} sub="The last six months" />
        <Columns points={series(items, report.month, "leads")} month={report.month} title="Leads" sub="The last six months" />
      </div>
      <Card>
        <Head kicker="Delivered" title="Campaigns sent" sub={`${sent} in ${monthName(report.month)}`} />
        <Table
          head={["Campaign", "Channel", "Date"]}
          align={["l", "l", "r"]}
          rows={report.campaigns.map((c) => [
            c.title || "Untitled campaign",
            <span key="ch" className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${c.channel === "WhatsApp" ? "bg-[color:var(--g-e6f4df)] text-[#2F7D32]" : "bg-[#E8EDFD] text-[#2F5BD3]"}`}>{c.channel}</span>,
            <span key="d" className="text-[#6B6A65]">{c.date ? new Date(`${c.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "–"}</span>,
          ])}
        />
      </Card>
      {(report.notes || report.reportUrl) && (
        <Card>
          <Head kicker="From your team" title="Notes" />
          {report.notes && <p className="whitespace-pre-line text-[14px] leading-relaxed text-[#3A3A36]">{report.notes}</p>}
          {report.reportUrl && (
            <a href={report.reportUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex h-10 items-center rounded-full border border-[#ECEAE4] px-4 text-sm font-medium hover:bg-[#F7F6F3] print:hidden">
              Open the detailed report
            </a>
          )}
        </Card>
      )}
    </div>
  );
}

function Strategy({ token, calendar }: { token: string; calendar: string }) {
  const { data, error, loading } = useEmail<{ items: EmailPlanItem[] }>(token, calendar, "strategy");
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <Placeholder cards={4} />;
  if (error) return <Empty text={error} />;
  const items = data?.items ?? [];
  if (!items.length) return <Empty text="The plan for your campaigns will appear here." />;
  const plan = items.find((p) => p.period === open);
  if (plan) return <EmailPlan plan={plan} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-4">
      {items.map((p, i) => (
        <ListCard key={p.period} index={i} title={p.period} latest={i === 0} subtitle={p.title ?? undefined} onOpen={() => setOpen(p.period)}>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat value={exact(p.deliverables.email)} label="Email campaigns" />
            <Stat value={exact(p.deliverables.whatsapp)} label="WhatsApp campaigns" />
            <Stat value={p.goals.openRate == null ? "–" : `${exact(p.goals.openRate, 1)}%`} label="Open rate goal" />
            <Stat value={exact(p.goals.leads)} label="Leads goal" />
          </div>
        </ListCard>
      ))}
    </div>
  );
}

function EmailPlan({ plan, onBack }: { plan: EmailPlanItem; onBack: () => void }) {
  const goals = [
    { label: "Contact list size", value: exact(plan.goals.listSize) },
    { label: "Open rate", value: plan.goals.openRate == null ? "–" : `${exact(plan.goals.openRate, 1)}%` },
    { label: "Click rate", value: plan.goals.clickRate == null ? "–" : `${exact(plan.goals.clickRate, 1)}%` },
    { label: "Leads", value: exact(plan.goals.leads) },
  ];
  return (
    <div className="space-y-4">
      <BackBar label="All plans" onBack={onBack} />
      <Card className="bg-[#141413] text-white">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">Email & WhatsApp plan</p>
        <h2 className="mt-1 text-[28px] font-semibold tracking-[-0.03em] md:text-[34px]">{plan.period}</h2>
        {plan.title && <p className="mt-1 text-[14px] text-white/70">{plan.title}</p>}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <Head kicker="What we'll send" title="Campaigns" />
          <div className="grid grid-cols-2 gap-3">
            <Stat value={exact(plan.deliverables.email)} label="Email campaigns" />
            <Stat value={exact(plan.deliverables.whatsapp)} label="WhatsApp campaigns" />
          </div>
        </Card>
        <Card>
          <Head kicker="What we're aiming for" title="Goals" />
          <div className="grid grid-cols-2 gap-3">
            {goals.map((g) => (
              <Stat key={g.label} value={g.value} label={g.label} />
            ))}
          </div>
        </Card>
      </div>
      {plan.notes && (
        <Card>
          <Head kicker="From your team" title="Notes" />
          <p className="whitespace-pre-line text-[14px] leading-relaxed text-[#3A3A36]">{plan.notes}</p>
        </Card>
      )}
    </div>
  );
}
