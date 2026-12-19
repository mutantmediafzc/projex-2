"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";

/** The bits of a completed task a follow-up inherits. */
export type FollowUpSource = {
  id: string;
  name: string;
  priority: "low" | "medium" | "high" | null;
  type: string | null;
  source: string | null;
  project_id: string | null;
  lead_submission_id: string | null;
  assigned_user_id: string | null;
};

type UserOption = { id: string; name: string };

const QUICK_DUE: { key: string; label: string; days: number }[] = [
  { key: "tomorrow", label: "Tomorrow", days: 1 },
  { key: "3days", label: "In 3 days", days: 3 },
  { key: "week", label: "Next week", days: 7 },
  { key: "2weeks", label: "In 2 weeks", days: 14 },
];

const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "call", label: "Call" },
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "online_meeting", label: "Online meeting" },
  { value: "in_person_meeting", label: "In-person meeting" },
  { value: "deadline", label: "Deadline" },
];

/** yyyy-mm-dd for today plus n days, in the viewer's time zone (module helper keeps render pure). */
function dateFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function followUpName(name: string) {
  return /^follow[- ]up:/i.test(name) ? name : `Follow up: ${name}`;
}

type Props = {
  task: FollowUpSource;
  onCreated: (taskId: string) => void;
  onSkip: () => void;
  /** "modal" renders its own overlay; "inline" sits inside another panel. */
  variant?: "modal" | "inline";
};

export default function FollowUpTaskForm({ task, onCreated, onSkip, variant = "inline" }: Props) {
  const [name, setName] = useState(() => followUpName(task.name));
  const [quick, setQuick] = useState("3days");
  const [due, setDue] = useState(() => dateFromToday(3));
  const [time, setTime] = useState("10:00");
  const [type, setType] = useState(task.type && TYPE_OPTIONS.some((option) => option.value === task.type) ? task.type : "todo");
  const [assigneeId, setAssigneeId] = useState(task.assigned_user_id || "");
  const [notes, setNotes] = useState("");
  const [users, setUsers] = useState<UserOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabaseClient
      .from("users")
      .select("id, full_name, email")
      .or("is_active.is.null,is_active.eq.true")
      .order("full_name")
      .then(({ data }) => {
        if (!active || !data) return;
        setUsers(data.map((row) => ({ id: row.id as string, name: (row.full_name as string | null) || (row.email as string) || "Unknown" })));
      });
    return () => {
      active = false;
    };
  }, []);

  async function create() {
    if (!name.trim()) {
      setError("Give the follow-up a name.");
      return;
    }
    setSaving(true);
    setError(null);
    const { data: auth } = await supabaseClient.auth.getUser();
    const me = auth?.user;
    if (!me) {
      setSaving(false);
      setError("You need to be signed in.");
      return;
    }
    const meta = (me.user_metadata || {}) as Record<string, string | undefined>;
    const myName =
      users.find((user) => user.id === me.id)?.name || [meta.first_name, meta.last_name].filter(Boolean).join(" ") || me.email || "Unknown";
    const assignee = assigneeId || me.id;
    const activityDate = due ? new Date(`${due}T${time || "10:00"}:00`).toISOString() : null;

    const { data, error: insertError } = await supabaseClient
      .from("tasks")
      .insert({
        name: name.trim(),
        content: notes.trim() || null,
        status: "not_started",
        priority: task.priority || "medium",
        type,
        activity_date: activityDate,
        project_id: task.project_id,
        lead_submission_id: task.lead_submission_id,
        source: task.source === "admin" ? "admin" : "operations",
        assigned_user_id: assignee,
        assigned_user_name: users.find((user) => user.id === assignee)?.name || myName,
        created_by_user_id: me.id,
        created_by_name: myName,
      })
      .select("id")
      .single();
    setSaving(false);
    if (insertError || !data) {
      setError(insertError?.message || "Could not create the follow-up.");
      return;
    }
    await supabaseClient.from("task_history").insert({
      task_id: data.id,
      action_type: "created",
      field_name: "follow_up_of",
      old_value: null,
      new_value: task.name,
      changed_by_user_id: me.id,
      changed_by_name: myName,
    });
    onCreated(data.id as string);
  }

  const body = (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
            <path d="m5 12 5 5L20 7" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">Task done. What&apos;s next?</p>
          <p className="truncate text-sm text-slate-500">Add a follow-up for &ldquo;{task.name}&rdquo;</p>
        </div>
      </div>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Follow-up task</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
        />
      </label>

      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">Due</span>
        <div className="flex flex-wrap gap-2">
          {QUICK_DUE.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => {
                setQuick(option.key);
                setDue(dateFromToday(option.days));
              }}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                quick === option.key
                  ? "border-brand-olive bg-brand-olive-tint text-brand-brown"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-[1fr_8rem] gap-2">
          <input
            type="date"
            value={due}
            onChange={(event) => {
              setQuick("");
              setDue(event.target.value);
            }}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            aria-label="Due date"
          />
          <input
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            aria-label="Due time"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Type</span>
          <select value={type} onChange={(event) => setType(event.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Assign to</span>
          <select
            value={assigneeId}
            onChange={(event) => setAssigneeId(event.target.value)}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="">Me</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Notes</span>
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
          placeholder="What needs to happen next?"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
        />
      </label>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onSkip} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
          No follow-up
        </button>
        <button
          type="button"
          onClick={() => void create()}
          disabled={saving}
          className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {saving ? "Creating..." : "Create follow-up"}
        </button>
      </div>
    </div>
  );

  if (variant === "inline") {
    return <div className="rounded-xl border border-brand-olive/40 bg-brand-cream/60 p-4">{body}</div>;
  }

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/30 p-4" onClick={(event) => event.target === event.currentTarget && onSkip()}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">{body}</div>
    </div>,
    document.body,
  );
}
