"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseClient } from "@/lib/supabaseClient";

type Props = {
  /** A Social Media calendar (social_projects.id). Booked hours come from its posts' Production tab. */
  socialProjectId?: string;
  /** A Performance Marketing project (projects.id). */
  projectId?: string;
};

type Row = { id: string; month: string; hours: number };

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const monthKey = (year: number, monthIndex: number) => `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
const formatHours = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** Monthly shoot hours for one calendar: what the client gets each month, what is booked on shoots, and what is left. */
export default function ShootHours({ socialProjectId, projectId }: Props) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [booked, setBooked] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const column = socialProjectId ? "social_project_id" : "project_id";
  const calendarId = socialProjectId ?? projectId ?? "";

  const load = useCallback(async () => {
    const start = `${year}-01-01`;
    const end = `${year + 1}-01-01`;
    const [allowanceRes, postsRes] = await Promise.all([
      supabaseClient.from("shoot_hour_allowances").select("id, month, hours").eq(column, calendarId).gte("month", start).lt("month", end),
      socialProjectId
        ? supabaseClient
            .from("social_posts")
            .select("shoot_date, shoot_hours")
            .eq("project_id", socialProjectId)
            .eq("requires_shoot", true)
            .neq("shoot_status", "cancelled")
            .gte("shoot_date", start)
            .lt("shoot_date", end)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (allowanceRes.error) setError(allowanceRes.error.message);
    const nextRows: Record<string, Row> = {};
    ((allowanceRes.data ?? []) as Row[]).forEach((row) => {
      nextRows[row.month.slice(0, 10)] = { ...row, hours: Number(row.hours) };
    });
    const nextBooked: Record<string, number> = {};
    ((postsRes.data ?? []) as { shoot_date: string | null; shoot_hours: number | null }[]).forEach((post) => {
      if (!post.shoot_date) return;
      const key = `${post.shoot_date.slice(0, 7)}-01`;
      nextBooked[key] = (nextBooked[key] ?? 0) + Number(post.shoot_hours || 0);
    });
    setRows(nextRows);
    setBooked(nextBooked);
    setDrafts({});
    setLoading(false);
  }, [year, column, calendarId, socialProjectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(key: string) {
    const draft = drafts[key];
    if (draft === undefined) return;
    const existing = rows[key];
    const value = draft.trim() === "" ? null : Number(draft);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      setError("Enter the hours as a number, for example 8 or 7.5.");
      return;
    }
    if ((existing?.hours ?? null) === value) {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    setSaving(key);
    setError(null);
    let result;
    if (value === null) result = existing ? await supabaseClient.from("shoot_hour_allowances").delete().eq("id", existing.id) : { error: null };
    else if (existing) result = await supabaseClient.from("shoot_hour_allowances").update({ hours: value, updated_at: new Date().toISOString() }).eq("id", existing.id);
    else result = await supabaseClient.from("shoot_hour_allowances").insert({ [column]: calendarId, month: key, hours: value });
    setSaving(null);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    await load();
  }

  /** Copies a month's hours to every later month of the year that has none yet. */
  async function fillRest(fromIndex: number) {
    const source = rows[monthKey(year, fromIndex)];
    if (!source) return;
    const inserts = MONTH_NAMES.map((_, index) => monthKey(year, index))
      .filter((key, index) => index > fromIndex && !rows[key])
      .map((key) => ({ [column]: calendarId, month: key, hours: source.hours }));
    if (!inserts.length) return;
    setSaving("fill");
    const { error: insertError } = await supabaseClient.from("shoot_hour_allowances").insert(inserts);
    setSaving(null);
    if (insertError) setError(insertError.message);
    await load();
  }

  const now = new Date();
  const currentKey = monthKey(now.getFullYear(), now.getMonth());
  const th = "whitespace-nowrap border-b border-slate-200 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-900";
  const td = "border-b border-slate-100 px-4 py-2.5";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Shoot hours</h2>
          <p className="text-sm text-slate-500">
            {socialProjectId
              ? "Hours the client gets each month. Shoots booked in a post's Production tab count against the month of the shoot date."
              : "Hours the client gets each month for shoots."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setYear((value) => value - 1)} aria-label="Previous year" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
            ←
          </button>
          <span className="w-14 text-center text-sm font-semibold text-slate-900">{year}</span>
          <button type="button" onClick={() => setYear((value) => value + 1)} aria-label="Next year" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
            →
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className={th}>Month</th>
                  <th className={th}>Hours given</th>
                  {socialProjectId && <th className={th}>Booked</th>}
                  {socialProjectId && <th className={th}>Left</th>}
                  <th className={th} />
                </tr>
              </thead>
              <tbody>
                {MONTH_NAMES.map((name, index) => {
                  const key = monthKey(year, index);
                  const row = rows[key];
                  const used = booked[key] ?? 0;
                  const left = row ? row.hours - used : null;
                  const draft = drafts[key];
                  return (
                    <tr key={key} className={key === currentKey ? "bg-brand-olive-tint/40" : undefined}>
                      <td className={`${td} whitespace-nowrap font-medium text-slate-900`}>
                        {name}
                        {key === currentKey && <span className="ml-2 rounded-full bg-brand-olive px-2 py-0.5 text-[10px] font-semibold text-white">This month</span>}
                      </td>
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={draft ?? (row ? String(row.hours) : "")}
                            placeholder="Not set"
                            onChange={(event) => setDrafts((prev) => ({ ...prev, [key]: event.target.value }))}
                            onBlur={() => void save(key)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") event.currentTarget.blur();
                            }}
                            className="h-9 w-28 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                          />
                          <span className="text-xs text-slate-500">{saving === key ? "Saving..." : "hours"}</span>
                        </div>
                      </td>
                      {socialProjectId && <td className={`${td} whitespace-nowrap text-slate-700`}>{formatHours(used)} h</td>}
                      {socialProjectId && (
                        <td className={`${td} whitespace-nowrap ${left !== null && left < 0 ? "font-semibold text-rose-600" : "text-slate-700"}`}>
                          {left === null ? <span className="text-slate-400">Not set</span> : `${formatHours(left)} h${left < 0 ? " over" : ""}`}
                        </td>
                      )}
                      <td className={`${td} text-right`}>
                        {row && index < 11 && (
                          <button type="button" disabled={saving === "fill"} onClick={() => void fillRest(index)} className="whitespace-nowrap text-xs font-semibold text-brand-olive hover:underline disabled:opacity-50">
                            Use for the rest of {year}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
