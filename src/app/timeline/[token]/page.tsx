"use client";

import { use, useEffect, useMemo, useState } from "react";
import Image from "next/image";

type Step = { id: string; name: string; status: "done" | "in_progress" | "planned"; date: string; completedAt: string | null };
type Data = { project: { name: string; status: string | null; companyName: string | null; logoUrl: string | null }; steps: Step[] };

const STATUS: Record<Step["status"], { label: string; pill: string; dot: string }> = {
  done: { label: "Done", pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500 ring-emerald-100" },
  in_progress: { label: "In progress", pill: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500 ring-amber-100" },
  planned: { label: "Planned", pill: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-white ring-slate-200 border-2 border-slate-300" },
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function monthLabel(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** Public project timeline a client opens from a Share Project Timeline link. */
export default function SharedTimelinePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/share/timeline/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!alive) return;
        if (!response.ok) setError(body.error || "This link isn't valid.");
        else setData(body as Data);
      })
      .catch(() => alive && setError("Couldn't load the timeline. Check your connection and try again."));
    return () => {
      alive = false;
    };
  }, [token]);

  const months = useMemo(() => {
    const groups: { label: string; steps: Step[] }[] = [];
    (data?.steps ?? []).forEach((step) => {
      const label = monthLabel(step.date);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.steps.push(step);
      else groups.push({ label, steps: [step] });
    });
    return groups;
  }, [data]);

  const total = data?.steps.length ?? 0;
  const done = data?.steps.filter((step) => step.status === "done").length ?? 0;
  const progress = total ? Math.round((done / total) * 100) : 0;
  const nextStep = data?.steps.find((step) => step.status !== "done") ?? null;

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-cream px-6">
        <p className="max-w-md rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center text-sm text-slate-600">{error}</p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-cream">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-brand-olive" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-brand-cream px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center gap-4">
          {data.project.logoUrl ? (
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] bg-white">
              <Image src={data.project.logoUrl} alt="" fill sizes="56px" className="object-cover" />
            </span>
          ) : null}
          <div className="min-w-0">
            {data.project.companyName && <p className="text-sm font-medium text-slate-500">{data.project.companyName}</p>}
            <h1 className="text-2xl font-semibold text-slate-900">{data.project.name}</h1>
            <p className="text-sm text-slate-500">Project timeline</p>
          </div>
        </header>

        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Progress</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{progress}%</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand-olive" style={{ width: `${progress}%` }} />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Steps done</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {done} <span className="text-base font-medium text-slate-400">of {total}</span>
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Next step</p>
            <p className="mt-1 truncate font-semibold text-slate-900">{nextStep ? nextStep.name : "All done"}</p>
            {nextStep && <p className="text-xs text-slate-500">{formatDate(nextStep.date)}</p>}
          </div>
        </section>

        {total === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-500">The timeline will appear here once the first steps are planned.</p>
        ) : (
          <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            {months.map((group) => (
              <div key={group.label}>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{group.label}</h2>
                <ol className="relative ml-2 border-l border-slate-200">
                  {group.steps.map((step) => {
                    const meta = STATUS[step.status];
                    return (
                      <li key={step.id} className="relative pb-5 pl-6 last:pb-0">
                        <span className={`absolute -left-[7px] top-1 h-3.5 w-3.5 rounded-full ring-4 ${meta.dot}`} />
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className={`font-medium ${step.status === "done" ? "text-slate-500" : "text-slate-900"}`}>{step.name}</p>
                            <p className="text-xs text-slate-500">
                              {step.status === "done" && step.completedAt ? `Completed ${formatDate(step.completedAt)}` : `Due ${formatDate(step.date)}`}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${meta.pill}`}>{meta.label}</span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </section>
        )}

        <p className="text-center text-xs text-slate-400">Shared by Mutant Media</p>
      </div>
    </main>
  );
}
