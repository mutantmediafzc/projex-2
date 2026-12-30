"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";
import { useViewAs } from "@/lib/viewAs";
import DropboxChooseButton from "@/components/DropboxChooseButton";
import MediaCarousel, { type MediaItem } from "@/components/MediaCarousel";
import { AddPersonPicker, Avatar, type TeamUser } from "@/components/team/ProjectTeam";
import { TEAM_ROLES } from "@/lib/projectTeam";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, chooseFromDropbox, isDropboxConfigured, isVideoFile, toDropboxRawLink } from "@/lib/dropbox";
import { STAGE_LABELS, STAGE_ORDER, type StageKey } from "@/lib/postStageRules";
import { BRIEF_SECTIONS, GUIDELINE_STRICTNESS, REQUEST_TABLE, creativeStatusMeta, creativeTypeMeta, specsText, type CreativeBrief, type CreativeItem } from "@/lib/creatives";

type Staff = TeamUser & { name: string };
type HistoryRow = { id: string; actor_name: string | null; event: string; detail: string | null; created_at: string };

const SHOOT_STATUSES = [
  { key: "pending", label: "Pending" },
  { key: "scheduled", label: "Scheduled" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

/** The request's status follows its place in the creative flow. */
const READ_FIELD = "min-h-10 w-full rounded-lg border border-slate-200 bg-[#F7F6F3] px-3 py-2.5 text-sm text-slate-900";

/** A brief answer shown read-only, in the same box as the post window's fields. */
function Read({ value, multiline = false }: { value?: string | null; multiline?: boolean }) {
  return <div className={`${READ_FIELD} ${multiline ? "whitespace-pre-wrap" : ""}`}>{value?.trim() ? value : <span className="text-slate-400">Not given</span>}</div>;
}

const statusForStage = (stage: StageKey) => (stage === "published" ? "completed" : stage === "production" ? "approved" : "in_progress");

const fmtDay = (value: string | null | undefined) =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : null;

/**
 * An approved creative request on the creative calendar, laid out like the social media post window: the creative
 * flow along the top (Shoot to Live), the creative on the left (Performance Marketing only), and the Brief,
 * Production, Design/Editing and History tabs. The brief was fixed when the request was approved, so it is read-only.
 */
export default function RequestModal({
  item,
  onClose,
  onSaved,
  mode = "calendar",
  onEdit,
}: {
  item: CreativeItem;
  onClose: () => void;
  onSaved: () => void;
  /** "request": opened from Requests, with the approval step and no creative upload. "calendar": from the creative calendar. */
  mode?: "calendar" | "request";
  /** Opens the request form, for the requestor while it is Open. */
  onEdit?: () => void;
}) {
  const raw = item.raw;
  const viewAs = useViewAs();
  const requestStatus = (raw.status as string | null) ?? "open";
  const approved = requestStatus !== "open" && requestStatus !== "rejected";
  const showCreative = item.kind === "ad" && mode === "calendar";
  const [decision, setDecision] = useState<{ canDecide: boolean; approvers: string[]; role: string; defaultAssigned: string[] } | null>(null);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const brief: CreativeBrief = item.brief ?? {};
  const isAd = item.kind === "ad";
  const typeMeta = creativeTypeMeta(item.type);
  const company = (Array.isArray(raw.company) ? raw.company[0] : raw.company) as { name?: string; logo_url?: string | null } | null;

  const [tab, setTab] = useState<"brief" | "production" | "design" | "history">("brief");
  const [stage, setStage] = useState<StageKey>(((raw.stage as StageKey | null) ?? "production") as StageKey);
  const [assigned, setAssigned] = useState<string[]>((raw.assigned_ids as string[] | null) ?? []);
  const [requiresShoot, setRequiresShoot] = useState<boolean>(Boolean(raw.requires_shoot));
  const [shootStatus, setShootStatus] = useState<string>((raw.shoot_status as string | null) ?? "pending");
  const [shootDate, setShootDate] = useState<string>((raw.shoot_date as string | null) ?? "");
  const [assetsLink, setAssetsLink] = useState<string>((raw.raw_assets_link as string | null) ?? "");
  const [media, setMedia] = useState<MediaItem[]>(((raw.media_urls as MediaItem[] | null) ?? []).filter((m) => m?.url));
  const [staff, setStaff] = useState<Staff[]>([]);
  const [me, setMe] = useState<{ id: string; name: string | null } | null>(null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [usersRes, auth] = await Promise.all([
        supabaseClient.from("users").select("id, email, full_name, job_title, avatar_url, is_active").order("full_name"),
        supabaseClient.auth.getUser(),
      ]);
      if (!alive) return;
      const users = ((usersRes.data ?? []) as { id: string; email: string | null; full_name: string | null; job_title: string | null; avatar_url: string | null; is_active: boolean | null }[])
        .filter((user) => user.full_name && user.is_active !== false)
        .map((user) => {
          const parts = (user.full_name as string).split(" ");
          return { id: user.id, name: user.full_name as string, email: user.email, firstName: parts[0] || null, lastName: parts.slice(1).join(" ") || null, designation: user.job_title, avatar_url: user.avatar_url };
        });
      setStaff(users);
      const id = auth.data.user?.id ?? null;
      if (id) setMe({ id, name: users.find((user) => user.id === id)?.name ?? null });
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (tab !== "history") return;
    let alive = true;
    supabaseClient
      .from("creative_request_history")
      .select("id, actor_name, event, detail, created_at")
      .eq("request_id", item.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => alive && setHistory((data ?? []) as HistoryRow[]));
    return () => {
      alive = false;
    };
  }, [tab, item.id]);

  // Who approves it, and whether the person looking (or being previewed with "View as") can.
  useEffect(() => {
    if (requestStatus !== "open") return;
    let alive = true;
    void (async () => {
      const { data: session } = await supabaseClient.auth.getSession();
      const res = await fetch(`/api/creatives/decide?kind=${item.kind}&id=${item.id}${viewAs ? `&as=${viewAs.id}` : ""}`, { headers: { Authorization: `Bearer ${session.session?.access_token ?? ""}` } });
      const body = res.ok ? await res.json().catch(() => null) : null;
      if (alive && body) setDecision(body);
    })();
    return () => {
      alive = false;
    };
  }, [item.kind, item.id, requestStatus, viewAs]);

  async function decide(action: "approve" | "reject") {
    if (action === "approve" && !assigned.length) {
      setError("Choose who will create it.");
      return;
    }
    setDeciding(true);
    setError(null);
    const { data: session } = await supabaseClient.auth.getSession();
    const res = await fetch("/api/creatives/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` },
      body: JSON.stringify({ kind: item.kind, id: item.id, action, assigned }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setDeciding(false);
    if (!res.ok) {
      setError(body.error ?? "Could not save the decision.");
      return;
    }
    onSaved();
  }

  const lookerId = viewAs?.id ?? me?.id ?? null;
  const isRequestor = Boolean(lookerId) && lookerId === ((raw.created_by as string | null) ?? null);

  const nameOf = (id: string | null | undefined) => (id ? staff.find((person) => person.id === id)?.name ?? null : null);
  const currentIndex = STAGE_ORDER.indexOf(stage);

  async function pickCreative() {
    setPickError(null);
    try {
      const files = await chooseFromDropbox({ extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS], multiselect: true });
      if (!files.length) return;
      setMedia(
        [...files]
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
          .map((file) => ({ url: toDropboxRawLink(file.link), type: isVideoFile(file.name) ? ("video" as const) : ("image" as const) })),
      );
    } catch (e) {
      setPickError(e instanceof Error ? e.message : "Could not open Dropbox.");
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    const before = { stage: ((raw.stage as StageKey | null) ?? "production") as StageKey, assigned: ((raw.assigned_ids as string[] | null) ?? []).join(",") };
    const { error: saveError } = await supabaseClient
      .from(REQUEST_TABLE[item.kind as "ad" | "branding"])
      .update({
        stage,
        status: statusForStage(stage),
        assigned_ids: assigned,
        requires_shoot: requiresShoot,
        shoot_status: requiresShoot ? shootStatus : null,
        shoot_date: requiresShoot && shootDate ? shootDate : null,
        raw_assets_link: assetsLink.trim() || null,
        ...(isAd ? { media_urls: media } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.id);
    if (saveError) {
      setSaving(false);
      setError(saveError.message);
      return;
    }
    const events: { event: string; detail: string | null }[] = [];
    if (before.stage !== stage) events.push({ event: "moved", detail: `${STAGE_LABELS[before.stage]} → ${STAGE_LABELS[stage]}` });
    if (before.assigned !== assigned.join(",")) events.push({ event: "assigned", detail: assigned.map(nameOf).filter(Boolean).join(", ") || "Nobody" });
    if (events.length) {
      await supabaseClient.from("creative_request_history").insert(events.map((e) => ({ kind: item.kind, request_id: item.id, actor_id: me?.id ?? null, actor_name: me?.name ?? null, ...e })));
    }
    setSaving(false);
    onSaved();
  }

  // Styles shared with the post window.
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";
  const readField = READ_FIELD;
  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const sectionTitle = "text-xs font-semibold uppercase tracking-wide text-slate-900";
  const chipOn = "inline-flex h-9 items-center gap-2 rounded-full border border-brand-olive bg-brand-olive-tint px-3.5 text-sm font-medium text-slate-900";
  const chipOff = "inline-flex h-9 items-center gap-2 rounded-full border border-dashed border-slate-300 px-3.5 text-sm text-slate-400";
  const links = brief.inspiration_links?.filter(Boolean) ?? (brief.inspiration ? [brief.inspiration] : []);
  const textFields = BRIEF_SECTIONS.flatMap((section) => section.fields.map((f) => ({ ...f, section: section.title }))).filter((f) => !f.kind || f.kind === "text");

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 p-2 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="flex h-full max-h-[920px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            {company?.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={company.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-full border-2 border-white shadow-[0_0_0_1px_#E8E6E0] object-cover" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-olive text-sm font-bold text-white">{(item.companyName || "?")[0]}</span>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-slate-900">{item.title}</h2>
              <p className="truncate text-xs text-slate-500">
                <span className="font-medium text-slate-700">{item.companyName}</span>
                {fmtDay(item.date) ? ` · ${fmtDay(item.date)}` : ""} · {typeMeta.label}
                {item.reference ? ` · ${item.reference}` : ""}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100">
            ×
          </button>
        </div>

        {/* Creative flow: on the creative calendar only, not in the request window */}
        {mode === "calendar" && (
        <div className="shrink-0 border-b border-slate-200 bg-brand-cream/40 px-5 py-3">
          <ol className="flex items-start gap-1 overflow-x-auto overflow-y-hidden pb-1 scrollbar-hide">
            {STAGE_ORDER.map((step, index) => {
              const done = index < currentIndex;
              const current = index === currentIndex;
              return (
                <li key={step} className="flex min-w-[104px] flex-1 flex-col items-center">
                  <div className="flex w-full items-center">
                    <span className={`h-0.5 flex-1 ${index === 0 ? "bg-transparent" : done || current ? "bg-brand-olive" : "bg-slate-200"}`} />
                    <button
                      type="button"
                      disabled={!approved}
                      onClick={() => setStage(step)}
                      title={approved ? `Move to ${STAGE_LABELS[step]}` : "Approve the request first"}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                        current ? "border-brand-olive bg-brand-olive text-white" : done ? "border-brand-olive bg-white text-brand-olive hover:bg-brand-olive-tint" : "border-slate-300 bg-white text-slate-500 hover:border-brand-olive hover:text-brand-olive"
                      }`}
                    >
                      {done ? (
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                          <path d="m5 12 5 5L20 7" />
                        </svg>
                      ) : (
                        index + 1
                      )}
                    </button>
                    <span className={`h-0.5 flex-1 ${index === STAGE_ORDER.length - 1 ? "bg-transparent" : done ? "bg-brand-olive" : "bg-slate-200"}`} />
                  </div>
                  <span className={`mt-1.5 text-center text-[11px] leading-tight ${current ? "font-semibold text-slate-900" : "text-slate-600"}`}>{STAGE_LABELS[step]}</span>
                </li>
              );
            })}
          </ol>
        </div>
        )}

        {/* The request: its status, the approval step (Open), and editing for the requestor */}
        {mode === "request" && (
          <div className="shrink-0 space-y-3 border-b border-slate-200 px-5 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${creativeStatusMeta(requestStatus).pill}`}>{creativeStatusMeta(requestStatus).label}</span>
              <p className="min-w-0 flex-1 text-sm text-slate-700">
                {requestStatus === "open"
                  ? `Waiting for approval${decision ? (decision.approvers.length ? ` by ${decision.approvers.join(", ")} (${decision.role})` : `: nobody is set as ${decision.role} on this project in Team Management`) : ""}.`
                  : requestStatus === "rejected"
                    ? `Rejected${nameOf(raw.decided_by as string | null) ? ` by ${nameOf(raw.decided_by as string | null)}` : ""}.`
                    : `Approved${nameOf(raw.decided_by as string | null) ? ` by ${nameOf(raw.decided_by as string | null)}` : ""}. On the client's creative calendar.`}
              </p>
              {requestStatus === "open" && isRequestor && onEdit && (
                <button type="button" onClick={onEdit} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                  Edit request
                </button>
              )}
              {requestStatus === "open" && decision?.canDecide && !approving && !rejecting && (
                <>
                  <button type="button" onClick={() => (setRejecting(true), setError(null))} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                    Reject
                  </button>
                  <button type="button" onClick={() => (setApproving(true), setError(null), setAssigned((current) => (current.length ? current : decision.defaultAssigned)))} className="rounded-full bg-brand-brown px-5 py-1.5 text-sm font-semibold text-white hover:opacity-90">
                    Approve
                  </button>
                </>
              )}
            </div>
            {approving && (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-semibold text-slate-900">Who will create or edit it?</p>
                <p className="-mt-2 text-xs text-slate-500">The project&apos;s Creative people are picked for you. Change it if needed.</p>
                <div className="flex flex-wrap items-center gap-2">
                  {assigned
                    .map((id) => staff.find((person) => person.id === id))
                    .filter((person): person is Staff => Boolean(person))
                    .map((person) => (
                      <span key={person.id} className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-white pl-1 pr-2.5 text-sm text-slate-900">
                        <Avatar user={person} size="h-6 w-6 text-[9px]" />
                        {person.name}
                        <button type="button" onClick={() => setAssigned((current) => current.filter((id) => id !== person.id))} aria-label={`Remove ${person.name}`} className="text-slate-400 hover:text-rose-600">
                          ×
                        </button>
                      </span>
                    ))}
                  <AddPersonPicker users={staff} selectedIds={assigned} onChange={setAssigned} />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={deciding} onClick={() => setApproving(false)} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                    Cancel
                  </button>
                  <button type="button" disabled={deciding || !assigned.length} onClick={() => void decide("approve")} className="rounded-full bg-brand-brown px-5 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                    {deciding ? "Approving…" : "Approve request"}
                  </button>
                </div>
              </div>
            )}
            {rejecting && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-100 bg-rose-50 p-3">
                <p className="flex-1 text-sm text-rose-800">Reject this request? The requestor and Traffic are told.</p>
                <button type="button" disabled={deciding} onClick={() => setRejecting(false)} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-900">
                  Cancel
                </button>
                <button type="button" disabled={deciding} onClick={() => void decide("reject")} className="rounded-full bg-rose-600 px-5 py-1.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                  {deciding ? "Rejecting…" : "Reject request"}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left: the ad creative (Performance Marketing, on the creative calendar only) */}
          {showCreative && (
            <aside className="shrink-0 border-b border-slate-200 bg-slate-50 p-4 sm:w-80 sm:overflow-y-auto sm:border-b-0 sm:border-r">
              <p className={`${sectionTitle} mb-2`}>Creative</p>
              {media.length ? (
                <div className="space-y-2">
                  <MediaCarousel items={media} fullscreen={false} />
                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    <button type="button" onClick={() => void pickCreative()} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-slate-900 hover:bg-slate-50">
                      Replace
                    </button>
                    <button type="button" onClick={() => setMedia([])} className="rounded-full px-2 py-1.5 text-rose-600 hover:bg-rose-50">
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void pickCreative()}
                  disabled={!isDropboxConfigured()}
                  className="mx-auto flex aspect-[4/5] w-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 text-center text-slate-500 enabled:hover:border-[#0061FE] enabled:hover:text-[#0061FE] disabled:cursor-not-allowed sm:w-full"
                >
                  <svg className="h-9 w-9" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M6 2 0 5.9l6 3.9 6-3.9L6 2Zm12 0-6 3.9 6 3.9 6-3.9L18 2ZM0 13.7l6 3.9 6-3.9-6-3.9-6 3.9Zm18-3.9-6 3.9 6 3.9 6-3.9-6-3.9ZM6 18.9l6 3.9 6-3.9-6-3.9-6 3.9Z" />
                  </svg>
                  {isDropboxConfigured() ? (
                    <>
                      <span className="text-sm font-medium">Choose from Dropbox</span>
                      <span className="text-[11px] text-slate-400">Image or video, pick several for a set of ads</span>
                    </>
                  ) : (
                    <span className="text-xs">Dropbox isn&apos;t connected to Cream yet</span>
                  )}
                </button>
              )}
              {pickError && <p className="mt-2 text-xs text-rose-600">{pickError}</p>}
            </aside>
          )}

          {/* Right: details in tabs */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 gap-1 border-b border-slate-200 px-5">
              {(
                [
                  { key: "brief", label: "Brief" },
                  { key: "production", label: "Production", dot: requiresShoot ? (shootStatus === "completed" ? "bg-emerald-500" : "bg-rose-500") : null },
                  { key: "design", label: "Design/Editing" },
                  { key: "history", label: "History" },
                ] as const
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium ${tab === t.key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                  {t.label}
                  {"dot" in t && t.dot && <span className={`ml-2 inline-block h-2.5 w-2.5 rounded-full align-middle ${t.dot}`} />}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {tab === "brief" && (
                <>
                  <section className="space-y-3">
                    <p className={sectionTitle}>Schedule and format</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className={label}>
                          Final due <span className="text-rose-500">*</span>
                        </label>
                        <Read value={fmtDay(raw.final_due as string | null)} />
                      </div>
                      <div>
                        <label className={label}>First draft due</label>
                        <Read value={fmtDay(raw.draft_due as string | null)} />
                      </div>
                      <div>
                        <label className={label}>
                          Type <span className="text-rose-500">*</span>
                        </label>
                        <Read value={typeMeta.label} />
                      </div>
                      <div>
                        <label className={label}>
                          Request owner <span className="text-rose-500">*</span>
                        </label>
                        <Read value={nameOf(item.ownerId)} />
                      </div>
                    </div>
                  </section>

                  <section className="space-y-3">
                    <p className={sectionTitle}>Specs / Platform</p>
                    {brief.spec_items?.length ? (
                      <div className="flex flex-wrap gap-2">
                        {brief.spec_items.map((spec) => (
                          <span key={spec.format} className={chipOn}>
                            {spec.format}
                            <span className="rounded-full bg-white px-1.5 text-xs font-semibold">{spec.quantity}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className={chipOff}>{specsText(brief.spec_items) || brief.specs || "No formats chosen"}</span>
                    )}
                  </section>

                  <section className="space-y-3">
                    <p className={sectionTitle}>Copy</p>
                    <div>
                      <label className={label}>
                        What are we creating? <span className="text-rose-500">*</span>
                      </label>
                      <Read value={item.title} />
                    </div>
                    <div>
                      <label className={label}>Key message</label>
                      <Read value={brief.key_message} multiline />
                    </div>
                    <div>
                      <label className={label}>CTA</label>
                      <Read value={brief.cta} />
                    </div>
                  </section>

                  <section className="space-y-3">
                    <p className={sectionTitle}>Brand</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className={label}>Existing brand guidelines?</label>
                        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
                          {(["yes", "no"] as const).map((value) => (
                            <span key={value} className={`flex h-10 items-center justify-center text-sm font-medium ${brief.has_guidelines === value ? "bg-brand-olive text-white" : "bg-white text-slate-400"}`}>
                              {value === "yes" ? "Yes" : "No"}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className={label}>How strict are they?</label>
                        <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-300">
                          {GUIDELINE_STRICTNESS.map((option) => (
                            <span key={option.value} className={`flex h-10 items-center justify-center px-1 text-center text-xs font-medium ${brief.guideline_strictness === option.value ? "bg-brand-olive text-white" : "bg-white text-slate-400"}`}>
                              {option.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className={label}>Brand guidelines / Assets</label>
                      {brief.guidelines_link ? (
                        <a href={brief.guidelines_link} target="_blank" rel="noopener noreferrer" className={`${readField} block truncate text-brand-olive underline`}>
                          {brief.guidelines_link}
                        </a>
                      ) : (
                        <Read value={null} />
                      )}
                    </div>
                  </section>

                  <section className="space-y-3">
                    <p className={sectionTitle}>Peg / Inspiration</p>
                    {links.length ? (
                      <ul className="space-y-2">
                        {links.map((link) => (
                          <li key={link}>
                            <a href={link} target="_blank" rel="noopener noreferrer" className={`${readField} block truncate text-brand-olive underline`}>
                              {link}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Read value={null} />
                    )}
                  </section>

                  <section className="space-y-3">
                    <p className={sectionTitle}>Details</p>
                    {textFields
                      .filter((f) => f.key !== "key_message" && f.key !== "cta")
                      .map((f) => (
                        <div key={f.key}>
                          <label className={label}>{f.label}</label>
                          <Read value={brief[f.key] as string | null | undefined} multiline />
                        </div>
                      ))}
                  </section>
                  <p className="rounded-lg bg-brand-cream/60 px-3 py-2 text-xs text-slate-600">{approved ? "The brief was fixed when the request was approved." : requestStatus === "open" ? "Only the person who made the request can change it, until it is approved." : "This request was rejected."}</p>
                </>
              )}

              {tab === "production" && (
                <section className="space-y-4">
                  <div>
                    <label className={label}>Requires a shoot?</label>
                    <div className="grid w-full max-w-xs grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
                      {[
                        { value: true, text: "Yes" },
                        { value: false, text: "No" },
                      ].map((option) => (
                        <button key={option.text} type="button" onClick={() => setRequiresShoot(option.value)} className={`h-10 text-sm font-medium ${requiresShoot === option.value ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                          {option.text}
                        </button>
                      ))}
                    </div>
                  </div>
                  {requiresShoot && (
                    <>
                      <div>
                        <label className={label}>Status</label>
                        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300 sm:grid-cols-4">
                          {SHOOT_STATUSES.map((option) => (
                            <button
                              key={option.key}
                              type="button"
                              onClick={() => setShootStatus(option.key)}
                              disabled={option.key === "completed" && !assetsLink.trim()}
                              title={option.key === "completed" && !assetsLink.trim() ? "Add the assets folder first" : undefined}
                              className={`h-10 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${shootStatus === option.key ? "bg-brand-olive text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="sm:max-w-xs">
                        <label className={label}>Shoot date</label>
                        <input type="date" value={shootDate} onChange={(e) => setShootDate(e.target.value)} className={field} />
                      </div>
                    </>
                  )}
                  <div>
                    <label className={label}>Assets</label>
                    <div className="flex gap-2">
                      <input type="url" value={assetsLink} onChange={(e) => setAssetsLink(e.target.value)} placeholder="Choose the assets folder from Dropbox" className={field} />
                      {assetsLink.trim() ? (
                        <a href={assetsLink} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#0061FE]/30 bg-white px-3 text-sm font-semibold text-[#0061FE] hover:bg-[#0061FE]/5">
                          Open in Dropbox
                        </a>
                      ) : (
                        <DropboxChooseButton compact folderselect label="Choose the assets folder from Dropbox" onChoose={(file) => setAssetsLink(file.link)} />
                      )}
                    </div>
                  </div>
                </section>
              )}

              {tab === "design" && (
                <section className="space-y-5">
                  <div className="rounded-2xl border border-slate-200 bg-white">
                    <p className="border-b border-slate-200 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-900">Design and editing</p>
                    <div className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                      <div className="sm:w-56 sm:shrink-0">
                        <p className="text-sm font-medium text-slate-900">{TEAM_ROLES.creative_ids.label}</p>
                        <p className="text-xs text-slate-500">{TEAM_ROLES.creative_ids.description}</p>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        {assigned
                          .map((id) => staff.find((person) => person.id === id))
                          .filter((person): person is Staff => Boolean(person))
                          .map((person) => (
                            <span key={person.id} className="inline-flex h-8 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-1 pr-2.5 text-sm text-slate-900">
                              <Avatar user={person} size="h-6 w-6 text-[9px]" />
                              {person.name}
                              <button type="button" onClick={() => setAssigned((current) => current.filter((id) => id !== person.id))} aria-label={`Remove ${person.name}`} className="text-slate-400 hover:text-rose-600">
                                ×
                              </button>
                            </span>
                          ))}
                        {assigned.length === 0 && <span className="text-sm text-amber-700">Not assigned</span>}
                      </div>
                      <div className="sm:ml-auto">
                        <AddPersonPicker users={staff} selectedIds={assigned} onChange={setAssigned} />
                      </div>
                    </div>
                  </div>
                  <p className="-mt-2 text-xs text-slate-500">Chosen when the request was approved{nameOf(raw.decided_by as string | null) ? ` by ${nameOf(raw.decided_by as string | null)}` : ""}. Change it here if needed.</p>
                </section>
              )}

              {tab === "history" && (
                <section>
                  {history === null ? (
                    <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                  ) : history.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">Nothing recorded yet. Approval, stage moves and designer changes will show here.</p>
                  ) : (
                    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                      {history.map((h) => (
                        <li key={h.id} className="relative">
                          <span className="absolute -left-[26px] top-1 h-3 w-3 rounded-full bg-brand-olive ring-4 ring-white" />
                          <p className="text-sm text-slate-800">
                            <span className="font-semibold text-slate-900">{h.actor_name ?? "Someone"}</span> {h.event === "moved" ? "moved it" : h.event === "assigned" ? "assigned" : h.event}
                            {h.detail ? `: ${h.detail}` : ""}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {new Date(h.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }).replace(/\b(am|pm)\b/i, (x) => x.toUpperCase())}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              )}
              {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
                {approved ? "Cancel" : "Close"}
              </button>
              {approved && (
                <button type="button" onClick={() => void save()} disabled={saving} className="rounded-full bg-brand-brown px-6 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
                  {saving ? "Saving…" : "Save changes"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
