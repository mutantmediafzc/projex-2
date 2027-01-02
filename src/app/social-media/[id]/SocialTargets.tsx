"use client";

import { useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

/**
 * Monthly targets on the content calendar, like the Articles & PR tab: Reels, Static posts and carousels, Stories.
 * Saved per month in social_projects.article_targets ({ "YYYY-MM": { reels, statics, stories } }), the same
 * column SEO & GEO clients use for their article targets (each client row is one service, so they never mix).
 */
type TargetKey = "reels" | "statics" | "stories";
type Targets = Partial<Record<TargetKey, number>>;
type PostLike = { content_type: string | null; workflow_status?: string | null };

const ROWS: { key: TargetKey; label: string; types: string[] }[] = [
  { key: "reels", label: "Reels", types: ["Reel (9:16)", "Reel (9:16) + Story (9:16)"] },
  { key: "statics", label: "Static posts and carousels", types: ["Static Post (4:5)", "Static Post (4:5) + Story (9:16)", "Carousel Post (4:5)"] },
  { key: "stories", label: "Stories", types: ["Story (9:16)", "Static Post (4:5) + Story (9:16)", "Reel (9:16) + Story (9:16)"] },
];
const KEYS = ROWS.map((row) => row.key);

function readTargets(raw: unknown): Record<string, Targets> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([key, value]) => /^\d{4}-\d{2}$/.test(key) && value && typeof value === "object")) as Record<string, Targets>;
}

export default function SocialTargets({ projectId, month, monthName, posts }: { projectId: string; month: string; monthName: string; posts: PostLike[] }) {
  const [byMonth, setByMonth] = useState<Record<string, Targets>>({});
  const [draft, setDraft] = useState<Record<TargetKey, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void supabaseClient
      .from("social_projects")
      .select("article_targets")
      .eq("id", projectId)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setByMonth(readTargets(data?.article_targets));
      });
    return () => {
      alive = false;
    };
  }, [projectId]);

  // A draft belongs to one month: moving month closes it.
  const [draftMonth, setDraftMonth] = useState(month);
  if (draftMonth !== month) {
    setDraftMonth(month);
    setDraft(null);
  }

  const targets = byMonth[month] ?? {};
  const summary = ROWS.map((row) => {
    const items = posts.filter((post) => row.types.includes(post.content_type ?? ""));
    const live = items.filter((post) => post.workflow_status === "published").length;
    const target = targets[row.key];
    // The month's target when one is set, otherwise what is planned this month.
    const total = typeof target === "number" ? target : items.length;
    return { ...row, planned: items.length, hasTarget: typeof target === "number", total, live, percent: total ? Math.min(100, Math.round((live / total) * 100)) : null };
  });

  async function save() {
    if (!draft) return;
    const next: Targets = {};
    for (const key of KEYS) {
      const value = draft[key].trim();
      if (value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0) next[key] = Math.round(Number(value));
    }
    const all = { ...byMonth };
    if (Object.keys(next).length) all[month] = next;
    else delete all[month];
    setSaving(true);
    const { error: saveError } = await supabaseClient.from("social_projects").update({ article_targets: all }).eq("id", projectId);
    setSaving(false);
    if (saveError) return setError(saveError.message);
    setError(null);
    setByMonth(all);
    setDraft(null);
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Monthly targets</span>
        {draft ? (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setDraft(null)} className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="button" onClick={() => void save()} disabled={saving} className="h-8 rounded-lg bg-brand-brown px-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {saving ? "Saving..." : "Save targets"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDraft(Object.fromEntries(KEYS.map((key) => [key, typeof targets[key] === "number" ? String(targets[key]) : ""])) as Record<TargetKey, string>)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Edit targets
          </button>
        )}
      </div>
      {error && <p className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {summary.map((row) => (
          <div key={row.key} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-slate-600">{row.label}</span>
              <span className="text-sm font-semibold text-slate-900">{row.percent === null ? "–" : `${row.percent}%`}</span>
            </div>
            {draft ? (
              <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={draft[row.key]}
                  onChange={(event) => setDraft({ ...draft, [row.key]: event.target.value })}
                  placeholder={String(row.planned)}
                  className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-base font-semibold text-slate-900"
                />
                in {monthName}
              </label>
            ) : (
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {row.live}
                <span className="text-base font-normal text-slate-500"> of {row.total} live</span>
              </p>
            )}
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#F1F0EC]">
              <div className={`h-full rounded-full ${row.percent !== null && row.percent >= 100 ? "bg-green-500" : "bg-amber-400"}`} style={{ width: `${row.percent ?? 0}%` }} />
            </div>
            {!draft && row.hasTarget && row.planned !== row.total && <p className="mt-1.5 text-xs text-slate-500">{row.planned} planned</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
