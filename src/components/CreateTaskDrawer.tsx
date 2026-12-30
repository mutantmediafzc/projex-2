"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabaseClient } from "@/lib/supabaseClient";

export const TASK_TYPE_LABELS: Record<string, string> = {
  todo: "To do",
  call: "Call",
  email: "Email",
  whatsapp: "WhatsApp",
  online_meeting: "Online meeting",
  in_person_meeting: "In-person meeting",
  lunch: "Lunch",
  deadline: "Deadline",
  linkedin: "LinkedIn",
};

export const TIMES = Array.from({ length: 48 }, (_, index) => {
  const hours = Math.floor(index / 2);
  const minutes = index % 2 ? "30" : "00";
  const value = `${String(hours).padStart(2, "0")}:${minutes}`;
  const label = `${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
  return { value, label };
});

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex items-center gap-3 text-sm text-slate-800">
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-brand-olive" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

export type TaskDraft = {
  type: string;
  name: string;
  dueDate: string;
  dueTime: string;
  reminder: boolean;
  priority: "medium" | "high";
  assigneeId: string | null;
  notes: string;
};

type Props = {
  /** Links the task to a company (company page). */
  companyId?: string | null;
  /** Fixed project (project page), or a list to choose from (company page). */
  projectId?: string | null;
  projects?: { id: string; name: string }[];
  users: { id: string; name: string }[];
  /** Who "Assign to" starts on (blank = me). */
  defaultAssigneeId?: string | null;
  /** Save somewhere else (e.g. a deal through its API). Return an error message, or null when saved. */
  submit?: (draft: TaskDraft) => Promise<string | null>;
  onClose: () => void;
  onCreated: () => void;
};

/** "Create a task" side panel, like a deal's task form. */
export default function CreateTaskDrawer({ companyId = null, projectId = null, projects, users, defaultAssigneeId = null, submit, onClose, onCreated }: Props) {
  // Task type only matters for sales (deal) tasks; project and company tasks are plain to-dos.
  const showType = Boolean(submit);
  const [type, setType] = useState("todo");
  const [name, setName] = useState(showType ? "To do" : "");
  const [nameTouched, setNameTouched] = useState(false);
  const [due, setDue] = useState(todayKey());
  const [time, setTime] = useState("12:00");
  const [reminder, setReminder] = useState(false);
  const [high, setHigh] = useState(false);
  const [assignee, setAssignee] = useState(defaultAssigneeId ?? "");
  const [project, setProject] = useState(projectId ?? "");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function create() {
    if (!name.trim()) {
      setError("Add a name for the task.");
      return;
    }
    if (!due) {
      setError("Choose a due date.");
      return;
    }
    setSaving(true);
    setError(null);
    if (submit) {
      const failure = await submit({
        type,
        name: name.trim(),
        dueDate: due,
        dueTime: time,
        reminder,
        priority: high ? "high" : "medium",
        assigneeId: assignee || null,
        notes: notes.trim(),
      });
      setSaving(false);
      if (failure) setError(failure);
      else onCreated();
      return;
    }
    const { data: auth } = await supabaseClient.auth.getUser();
    const me = auth?.user;
    if (!me) {
      setSaving(false);
      setError("Sign in again.");
      return;
    }
    const meName = users.find((user) => user.id === me.id)?.name || me.email || "Unknown";
    const assignedId = assignee || me.id;
    const { error: insertError } = await supabaseClient.from("tasks").insert({
      company_id: companyId,
      project_id: project || null,
      name: name.trim(),
      content: notes.trim() || null,
      type,
      status: "not_started",
      priority: high ? "high" : "medium",
      source: "operations",
      activity_date: new Date(`${due}T${time}:00`).toISOString(),
      reminder_enabled: reminder,
      assigned_user_id: assignedId,
      assigned_user_name: users.find((user) => user.id === assignedId)?.name || meName,
      created_by_user_id: me.id,
      created_by_name: meName,
    });
    setSaving(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    onCreated();
  }

  const label = "mb-1.5 block text-xs font-medium text-slate-600";
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none";

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/30 sm:p-6" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-label="Create a task" className="flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
          <h2 className="text-lg font-semibold text-slate-900">Create a task</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-600 hover:bg-white/60">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {showType && (
            <label className="block">
              <span className={label}>Task type</span>
              <select
                value={type}
                onChange={(event) => {
                  setType(event.target.value);
                  if (!nameTouched) setName(TASK_TYPE_LABELS[event.target.value] ?? "");
                }}
                className={field}
              >
                {Object.entries(TASK_TYPE_LABELS).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            <span className={label}>Name</span>
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameTouched(true);
              }}
              onFocus={(event) => !nameTouched && event.target.select()}
              autoFocus
              className={field}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={label}>
                Due date <span className="text-rose-600">*</span>
              </span>
              <input type="date" value={due} onChange={(event) => setDue(event.target.value)} className={field} />
            </label>
            <label className="block">
              <span className={label}>Time</span>
              <select value={time} onChange={(event) => setTime(event.target.value)} className={field}>
                {TIMES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className={label}>Assign to</span>
            <select value={assignee} onChange={(event) => setAssignee(event.target.value)} className={field}>
              <option value="">Me</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>

          {projects && !projectId && (
            <label className="block">
              <span className={label}>Project</span>
              <select value={project} onChange={(event) => setProject(event.target.value)} className={field}>
                <option value="">No project (company task)</option>
                {projects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div>
            <span className={label}>Set reminder</span>
            <Toggle on={reminder} onChange={setReminder} label={reminder ? "Remind the assignee before it's due" : "No reminder"} />
          </div>

          <div>
            <span className={label}>Task priority</span>
            <Toggle on={high} onChange={setHigh} label="Set task to high priority" />
          </div>

          <label className="block">
            <span className={label}>Notes</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={6}
              placeholder="Take notes here..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
            />
          </label>

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void create()}
            disabled={saving}
            className="rounded-full bg-brand-brown px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {saving ? "Creating..." : "Create"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
