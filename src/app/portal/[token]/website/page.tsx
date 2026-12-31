"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { usePortal } from "../portalData";
import Odometer from "../Odometer";
import { Card, Empty, Head, PickerPills, Placeholder, SectionHeader, TabBody } from "../ui";

type Tab = "overview" | "timeline";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "timeline", label: "Timeline" },
];
type Step = { id: string; name: string; status: "done" | "in_progress" | "planned"; date: string; completedAt: string | null };
const STATUS: Record<Step["status"], { label: string; cls: string; dot: string }> = {
  done: { label: "Done", cls: "bg-[color:var(--g-e6f4df)] text-[#2F7D32]", dot: "bg-[color:var(--g-b5d86a)]" },
  in_progress: { label: "In progress", cls: "bg-[#E8EDFD] text-[#2F5BD3]", dot: "bg-[#2F5BD3]" },
  planned: { label: "Planned", cls: "bg-[#F1F0EC] text-[#55544F]", dot: "bg-[#D9D7D0]" },
};
const PROJECT_STATUS: Record<string, string> = { active: "In progress", in_progress: "In progress", completed: "Completed", on_hold: "On hold", planning: "Planning" };
const date = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const monthOf = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

function useTimeline(link: string | null) {
  const [state, setState] = useState<{ link: string; steps: Step[] | null; error: string | null }>({ link: "", steps: null, error: null });
  useEffect(() => {
    if (!link) return;
    let alive = true;
    fetch(`/api/share/timeline/${encodeURIComponent(link)}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => alive && setState({ link, steps: ok ? ((body as { steps: Step[] }).steps ?? []) : null, error: ok ? null : ((body as { error?: string }).error ?? "Couldn't load the timeline.") }))
      .catch(() => alive && setState({ link, steps: null, error: "Couldn't load the timeline." }));
    return () => {
      alive = false;
    };
  }, [link]);
  const current = !!link && state.link === link;
  return { steps: current ? state.steps : null, error: current ? state.error : null, loading: !!link && !current };
}

export default function PortalWebsitePage() {
  return (
    <Suspense>
      <WebsiteSection />
    </Suspense>
  );
}

/** Website Development: each website or app project's progress and its timeline of steps. */
function WebsiteSection() {
  const { data } = usePortal();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const projects = data?.websites ?? [];
  const picked = projects.find((p) => p.id === params.get("project")) ?? projects[0];
  const tab: Tab = params.get("tab") === "timeline" ? "timeline" : "overview";
  const { steps, error, loading } = useTimeline(picked?.token ?? null);

  const go = (next: { tab?: Tab; project?: string }) => {
    const q = new URLSearchParams();
    q.set("project", next.project ?? picked?.id ?? "");
    const t = next.tab ?? tab;
    if (t !== "overview") q.set("tab", t);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  if (!picked) return <div className="px-4 py-4 md:px-6 lg:px-8"><Empty text="No website projects yet." /></div>;

  const total = steps?.length ?? picked.total;
  const done = steps ? steps.filter((s) => s.status === "done").length : picked.done;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const next = steps?.find((s) => s.status !== "done") ?? null;

  return (
    <div className="w-full px-4 pb-4 md:px-6 md:pt-6 lg:px-8">
      <SectionHeader title="Website Development" subtitle={next ? `Next up: ${next.name}, ${date(next.date)}.` : "Your website's progress and every step of the plan."} tabs={TABS} active={tab} onTab={(t) => go({ tab: t })} />
      <PickerPills items={projects} value={picked.id} onChange={(id) => go({ project: id })} />
      <TabBody id={`${picked.id}:${tab}`}>
        {loading ? (
          <Placeholder cards={4} />
        ) : error ? (
          <Empty text={error} />
        ) : tab === "overview" ? (
          <Overview name={picked.name} status={picked.status} steps={steps ?? []} pct={pct} done={done} total={total} next={next} onTimeline={() => go({ tab: "timeline" })} />
        ) : (
          <Timeline steps={steps ?? []} />
        )}
      </TabBody>
    </div>
  );
}

function Overview({ name, status, steps, pct, done, total, next, onTimeline }: { name: string; status: string | null; steps: Step[]; pct: number; done: number; total: number; next: Step | null; onTimeline: () => void }) {
  const active = steps.filter((s) => s.status === "in_progress");
  const upcoming = steps.filter((s) => s.status !== "done").slice(0, 5);
  const recent = steps
    .filter((s) => s.status === "done")
    .sort((a, b) => (b.completedAt ?? b.date).localeCompare(a.completedAt ?? a.date))
    .slice(0, 5);
  const tiles = [
    { label: "Steps done", value: `${done}`, sub: `of ${total}` },
    { label: "In progress", value: `${active.length}`, sub: active.length === 1 ? "step" : "steps" },
    { label: "Still to come", value: `${Math.max(0, total - done - active.length)}`, sub: "planned" },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="portal-rise" style={{ "--rise-delay": "0ms" } as React.CSSProperties}>
          <Card className="h-full bg-[#141413] text-white">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">{PROJECT_STATUS[status ?? ""] ?? "In progress"}</p>
            <h2 className="mt-1 text-[24px] font-semibold tracking-[-0.03em] md:text-[28px]">{name}</h2>
            <p className="mt-6 text-[56px] font-semibold leading-none tracking-[-0.05em] md:text-[72px]">
              <Odometer value={`${pct}%`} />
            </p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
              <div className="portal-grow h-full rounded-full bg-gradient-to-r from-[color:var(--g-c9e66b)] to-[color:var(--g-8db33a)]" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-3 text-[13px] text-white/70">{total ? `${done} of ${total} steps done` : "The plan is being prepared"}</p>
          </Card>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
          {tiles.map((t, i) => (
            <div key={t.label} className={`portal-rise ${i === 2 ? "col-span-2 lg:col-span-1" : ""}`} style={{ "--rise-delay": `${(i + 1) * 70}ms` } as React.CSSProperties}>
              <div className="flex h-full flex-col rounded-[22px] border border-[#ECEAE4] bg-white px-4 py-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F8D87]">{t.label}</p>
                <p className="mt-2 flex items-baseline gap-2">
                  <span className="text-[26px] font-semibold leading-none tracking-[-0.035em]">
                    <Odometer value={t.value} />
                  </span>
                  <span className="text-[13px] text-[#8F8D87]">{t.sub}</span>
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {next && (
        <Card className="bg-[color:var(--g-f2f9dc)]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--g-5b7a1f)]">Next step</p>
          <p className="mt-1 text-[19px] font-semibold tracking-[-0.02em]">{next.name}</p>
          <p className="text-[13px] text-[#55544F]">Due {date(next.date)}</p>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <Head kicker="Coming up" title="Up next" />
          <StepList steps={upcoming} empty="Every step is done." />
        </Card>
        <Card>
          <Head kicker="Delivered" title="Recently completed" />
          <StepList steps={recent} empty="Completed steps will show here." />
        </Card>
      </div>
      {total > 0 && (
        <button type="button" onClick={onTimeline} className="flex h-11 items-center rounded-full border border-[#ECEAE4] bg-white px-5 text-sm font-medium hover:bg-[#F7F6F3]">
          See the full timeline
        </button>
      )}
    </div>
  );
}

function StepList({ steps, empty }: { steps: Step[]; empty: string }) {
  if (!steps.length) return <p className="rounded-2xl bg-[#F7F6F3] px-4 py-6 text-center text-[13px] text-[#8F8D87]">{empty}</p>;
  return (
    <ul className="divide-y divide-[#F1F0EC]">
      {steps.map((s) => (
        <li key={s.id} className="flex items-center gap-3 py-3">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS[s.status].dot}`} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium">{s.name}</p>
            <p className="text-[12px] text-[#8F8D87]">{s.status === "done" && s.completedAt ? `Completed ${date(s.completedAt)}` : `Due ${date(s.date)}`}</p>
          </div>
          <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
        </li>
      ))}
    </ul>
  );
}

function Timeline({ steps }: { steps: Step[] }) {
  if (!steps.length) return <Empty text="The timeline will appear here once the first steps are planned." />;
  const groups: { label: string; steps: Step[] }[] = [];
  for (const s of steps) {
    const label = monthOf(s.date);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.steps.push(s);
    else groups.push({ label, steps: [s] });
  }
  return (
    <div className="space-y-4">
      {groups.map((g, i) => {
        const done = g.steps.filter((s) => s.status === "done").length;
        return (
          <div key={g.label} className="portal-rise" style={{ "--rise-delay": `${i * 70}ms` } as React.CSSProperties}>
            <Card>
              <div className="mb-4 flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-semibold tracking-[-0.02em] md:text-xl">{g.label}</h2>
                <span className="text-[13px] text-[#8F8D87]">
                  {done} of {g.steps.length} done
                </span>
              </div>
              <ol className="relative ml-1.5 border-l border-[#ECEAE4]">
                {g.steps.map((s) => (
                  <li key={s.id} className="relative pb-5 pl-6 last:pb-0">
                    <span className={`absolute -left-[6px] top-1.5 h-[11px] w-[11px] rounded-full ring-4 ring-white ${STATUS[s.status].dot}`} />
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={`text-[15px] font-medium ${s.status === "done" ? "text-[#6B6A65]" : ""}`}>{s.name}</p>
                        <p className="text-[12px] text-[#8F8D87]">{s.status === "done" && s.completedAt ? `Completed ${date(s.completedAt)}` : `Due ${date(s.date)}`}</p>
                      </div>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        );
      })}
    </div>
  );
}
