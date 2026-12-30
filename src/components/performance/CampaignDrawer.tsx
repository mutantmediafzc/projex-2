"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import {
  CAMPAIGN_SELECT,
  OBJECTIVES,
  PLATFORMS,
  campaignStatus,
  money,
  platformMeta,
  STATUS_PILL,
  type AdCampaign,
  type CampaignObjective,
  type PlatformBudget,
} from "@/lib/campaigns";

type ProjectOption = { id: string; name: string; company: string | null; isPerformance: boolean };

type Props = {
  /** The campaign to show; null creates a new one. */
  campaign: AdCampaign | null;
  /** Preselects the project when creating from a project. */
  projectId?: string | null;
  onClose: () => void;
  onSaved: (campaign: AdCampaign) => void;
  onDeleted: (id: string) => void;
};

function normalise(row: Record<string, unknown>): AdCampaign {
  const project = (Array.isArray(row.project) ? row.project[0] : row.project) as Record<string, unknown> | null;
  const company = project ? ((Array.isArray(project.company) ? project.company[0] : project.company) as { id: string; name: string; logo_url: string | null } | null) : null;
  return {
    ...(row as unknown as AdCampaign),
    platform_budgets: Array.isArray(row.platform_budgets) ? (row.platform_budgets as PlatformBudget[]) : [],
    project: project ? { id: project.id as string, name: project.name as string, company: company ?? null } : null,
  };
}

export { normalise as normaliseCampaign };

/** View and edit a campaign: date range, project, objective, and platforms with their budget split. */
export default function CampaignDrawer({ campaign, projectId = null, onClose, onSaved, onDeleted }: Props) {
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [name, setName] = useState(campaign?.name ?? "");
  const [project, setProject] = useState(campaign?.project_id ?? projectId ?? "");
  const [start, setStart] = useState(campaign?.start_date ?? "");
  const [end, setEnd] = useState(campaign?.end_date ?? "");
  const [objective, setObjective] = useState<CampaignObjective | null>(campaign?.objective ?? null);
  const [budgets, setBudgets] = useState<PlatformBudget[]>(campaign?.platform_budgets ?? []);
  const [currency] = useState(campaign?.currency ?? "AED");
  const [notes, setNotes] = useState(campaign?.description ?? "");
  const [active, setActive] = useState(campaign?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    supabaseClient
      .from("projects")
      .select("id, name, project_type, project_types, is_archived, company:companies(name)")
      .eq("is_archived", false)
      .order("name")
      .then(({ data }) => {
        if (!alive) return;
        setProjects(
          ((data ?? []) as Record<string, unknown>[]).map((row) => {
            const company = (Array.isArray(row.company) ? row.company[0] : row.company) as { name?: string } | null;
            const types = (row.project_types as string[] | null) ?? [row.project_type as string];
            return { id: row.id as string, name: row.name as string, company: company?.name ?? null, isPerformance: types.includes("performance_marketing") };
          }),
        );
      });
    return () => {
      alive = false;
    };
  }, []);

  const total = budgets.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const performanceProjects = useMemo(() => projects.filter((item) => item.isPerformance), [projects]);
  const otherProjects = useMemo(() => projects.filter((item) => !item.isPerformance), [projects]);
  const status = campaign ? campaignStatus({ start_date: start || null, end_date: end || null, is_active: active }) : null;

  function togglePlatform(key: string) {
    setBudgets((current) => (current.some((item) => item.platform === key) ? current.filter((item) => item.platform !== key) : [...current, { platform: key, amount: 0 }]));
  }

  async function save() {
    if (!name.trim()) return setError("Add a campaign name.");
    if (!project) return setError("Choose the project.");
    if (start && end && end < start) return setError("The end date is before the start date.");
    setSaving(true);
    setError(null);
    const payload = {
      name: name.trim(),
      project_id: project,
      start_date: start || null,
      end_date: end || null,
      objective,
      platform_budgets: budgets.map((item) => ({ platform: item.platform, amount: Number(item.amount) || 0 })),
      budget: total || null,
      currency,
      description: notes.trim() || null,
      is_active: active,
      updated_at: new Date().toISOString(),
    };
    const result = campaign
      ? await supabaseClient.from("marketing_campaigns").update(payload).eq("id", campaign.id).select(CAMPAIGN_SELECT).single()
      : await supabaseClient.from("marketing_campaigns").insert(payload).select(CAMPAIGN_SELECT).single();
    setSaving(false);
    if (result.error || !result.data) {
      setError(result.error?.message ?? "Could not save the campaign.");
      return;
    }
    onSaved(normalise(result.data as Record<string, unknown>));
  }

  async function remove() {
    if (!campaign) return;
    setSaving(true);
    const { error: deleteError } = await supabaseClient.from("marketing_campaigns").delete().eq("id", campaign.id);
    setSaving(false);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    onDeleted(campaign.id);
  }

  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label={campaign ? campaign.name : "New campaign"} className="flex h-full w-full max-w-lg flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">{campaign ? campaign.name : "New campaign"}</h2>
            {status && <span className={`mt-1.5 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_PILL[status]}`}>{status}</span>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <label className="block">
            <span className={label}>
              Campaign name <span className="text-rose-600">*</span>
            </span>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Winter Camp leads, Jan 2027" autoFocus={!campaign} className={field} />
          </label>

          <div>
            <span className={label}>
              Campaign date range
            </span>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs text-slate-500">Start</span>
                <input type="date" value={start} onChange={(event) => setStart(event.target.value)} className={field} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-slate-500">End</span>
                <input type="date" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)} className={field} />
              </label>
            </div>
          </div>

          <label className="block">
            <span className={label}>
              Project <span className="text-rose-600">*</span>
            </span>
            <select value={project} onChange={(event) => setProject(event.target.value)} className={field}>
              <option value="">Choose a project</option>
              {campaign?.project && !projects.some((item) => item.id === campaign.project?.id) && <option value={campaign.project.id}>{campaign.project.name}</option>}
              {performanceProjects.length > 0 && (
                <optgroup label="Performance Marketing projects">
                  {performanceProjects.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.company && !item.name.includes(item.company) ? ` (${item.company})` : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherProjects.length > 0 && (
                <optgroup label="Other projects">
                  {otherProjects.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.company && !item.name.includes(item.company) ? ` (${item.company})` : ""}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {campaign?.project && (
              <Link href={`/projects/${campaign.project.id}`} className="mt-1.5 inline-block text-xs font-semibold text-brand-olive hover:underline">
                Open project
              </Link>
            )}
          </label>

          <div>
            <span className={label}>Objective</span>
            <div className="grid grid-cols-2 gap-2">
              {OBJECTIVES.map((option) => {
                const on = objective === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setObjective(on ? null : option.key)}
                    className={`rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                      on ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-sm font-semibold text-slate-900">Platforms and budget</span>
              <span className="text-sm font-semibold text-slate-900">{money(total, currency)}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PLATFORMS.map((platform) => {
                const on = budgets.some((item) => item.platform === platform.key);
                return (
                  <button
                    key={platform.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => togglePlatform(platform.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      on ? "border-brand-olive bg-brand-olive-tint text-brand-brown" : "border-slate-300 bg-white text-slate-600 hover:border-slate-400"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: platform.colour }} />
                    {platform.label}
                  </button>
                );
              })}
            </div>

            {budgets.length > 0 && (
              <>
                {total > 0 && (
                  <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                    {budgets.map((item) => (
                      <span key={item.platform} style={{ width: `${((Number(item.amount) || 0) / total) * 100}%`, backgroundColor: platformMeta(item.platform).colour }} />
                    ))}
                  </div>
                )}
                <ul className="mt-3 space-y-2">
                  {budgets.map((item) => {
                    const meta = platformMeta(item.platform);
                    const share = total > 0 ? Math.round(((Number(item.amount) || 0) / total) * 100) : 0;
                    return (
                      <li key={item.platform} className="flex items-center gap-3">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: meta.colour }} />
                        <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{meta.label}</span>
                        <span className="w-10 text-right text-xs text-slate-500">{share}%</span>
                        <div className="relative w-36">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500">{currency}</span>
                          <input
                            type="number"
                            min={0}
                            inputMode="decimal"
                            value={item.amount || ""}
                            placeholder="0"
                            onChange={(event) =>
                              setBudgets((current) => current.map((row) => (row.platform === item.platform ? { ...row, amount: Number(event.target.value) || 0 } : row)))
                            }
                            aria-label={`${meta.label} budget`}
                            className="h-9 w-full rounded-lg border border-slate-300 pl-11 pr-2 text-right text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {budgets.length === 0 && <p className="mt-2 text-xs text-slate-500">Pick the platforms this campaign runs on, then set each one&apos;s budget.</p>}
          </div>

          <label className="block">
            <span className={label}>Notes</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              placeholder="Audience, offer, anything the team should know"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
            />
          </label>

          {campaign && (
            <button type="button" role="switch" aria-checked={!active} onClick={() => setActive((value) => !value)} className="flex items-center gap-3 text-sm text-slate-800">
              <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${!active ? "bg-amber-500" : "bg-slate-300"}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${!active ? "left-[22px]" : "left-0.5"}`} />
              </span>
              Paused
            </button>
          )}

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-5 py-3">
          {campaign ? (
            confirmDelete ? (
              <span className="flex items-center gap-2 text-sm">
                <span className="text-slate-700">Delete this campaign?</span>
                <button type="button" onClick={() => void remove()} disabled={saving} className="font-semibold text-rose-600 hover:underline">
                  Delete
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="font-semibold text-slate-600 hover:underline">
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-full px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50">
                Delete
              </button>
            )
          ) : (
            <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="rounded-full bg-brand-brown px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {saving ? "Saving..." : campaign ? "Save" : "Create"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
