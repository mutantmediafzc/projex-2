"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import FollowUpTaskForm from "@/components/FollowUpTaskForm";

/**
 * Task side panel, in the same drawer style as People and Companies.
 * Every field saves on its own (no edit mode). Completing the task offers a follow-up.
 * Props match the old TaskDetailModal so it can be swapped in anywhere.
 */

type TaskStatus = "not_started" | "in_progress" | "completed";
type TaskPriority = "low" | "medium" | "high";

type Task = {
  id: string;
  name: string;
  content: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  type: string | null;
  source: string | null;
  activity_date: string | null;
  created_at: string;
  updated_at: string | null;
  created_by_name: string | null;
  updated_by_name: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  project_id: string | null;
  lead_submission_id: string | null;
  project: { id: string; name: string } | null;
};

type ChecklistItem = { id: string; label: string; is_completed: boolean; sort_order: number };
type Comment = { id: string; body: string; author_name: string | null; created_at: string };
type HistoryEntry = {
  id: string;
  action_type: string;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by_name: string | null;
  created_at: string;
};
type UserOption = { id: string; name: string };

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "not_started", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Done" },
];

const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "call", label: "Call" },
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "online_meeting", label: "Online meeting" },
  { value: "in_person_meeting", label: "In-person meeting" },
  { value: "lunch", label: "Lunch" },
  { value: "deadline", label: "Deadline" },
];

const FIELD_LABELS: Record<string, string> = {
  name: "name",
  description: "notes",
  content: "notes",
  type: "type",
  status: "status",
  priority: "priority",
  due_date: "due date",
  assigned_to: "assignee",
  follow_up_of: "follow-up",
};

const STATUS_TEXT: Record<string, string> = { not_started: "To do", in_progress: "In progress", completed: "Done" };

function dateParts(value: string | null) {
  if (!value) return { date: "", time: "" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { date: value, time: "" };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: "", time: "" };
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function describeHistory(entry: HistoryEntry) {
  const field = entry.field_name ? FIELD_LABELS[entry.field_name] || entry.field_name.replace(/_/g, " ") : "";
  const show = (value: string | null) => {
    if (!value) return "empty";
    if (STATUS_TEXT[value]) return STATUS_TEXT[value];
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDateTime(value);
    return value.length > 60 ? `${value.slice(0, 60)}...` : value;
  };
  if (entry.action_type === "created" && entry.field_name === "follow_up_of") return `Created as a follow-up to "${show(entry.new_value)}"`;
  if (entry.action_type === "follow_up_created") return `Follow-up created: "${show(entry.new_value)}"`;
  if (entry.action_type === "created") return "Created the task";
  if (entry.action_type.startsWith("checklist")) return `Checklist: ${entry.action_type.replace("checklist_", "").replace(/_/g, " ")} "${show(entry.new_value || entry.old_value)}"`;
  if (field === "notes") return "Updated the notes";
  return `Changed ${field} from ${show(entry.old_value)} to ${show(entry.new_value)}`;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-center gap-3 py-1.5">
      <span className="text-sm text-slate-500">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const FIELD_CLASS =
  "h-9 w-full rounded-lg border border-transparent bg-transparent px-2 text-sm text-slate-900 hover:border-slate-300 focus:border-brand-olive focus:bg-white focus:outline-none";

type Props = {
  taskId: string;
  onClose: () => void;
  onStatusChange?: (taskId: string, status: TaskStatus) => void;
  onSave?: () => void;
  /** Optional deal name when the caller already knows it (deal rows are not readable from the browser). */
  dealName?: string | null;
};

export default function TaskPanel({ taskId, onClose, onStatusChange, onSave, dealName }: Props) {
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);

  const [nameDraft, setNameDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");
  const [savedHint, setSavedHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newItem, setNewItem] = useState("");
  const [editingItem, setEditingItem] = useState<{ id: string; label: string } | null>(null);
  const [newComment, setNewComment] = useState("");
  const [tab, setTab] = useState<"comments" | "history">("comments");
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [followUpCreated, setFollowUpCreated] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const [{ data: auth }, taskRes, checklistRes, commentsRes, historyRes, usersRes] = await Promise.all([
        supabaseClient.auth.getUser(),
        supabaseClient
          .from("tasks")
          .select(
            "id, name, content, status, priority, type, source, activity_date, created_at, updated_at, created_by_name, updated_by_name, assigned_user_id, assigned_user_name, project_id, lead_submission_id, project:projects(id, name)",
          )
          .eq("id", taskId)
          .single(),
        supabaseClient.from("task_checklist_items").select("id, label, is_completed, sort_order").eq("task_id", taskId).order("sort_order"),
        supabaseClient.from("task_comments").select("id, body, author_name, created_at").eq("task_id", taskId).order("created_at"),
        supabaseClient
          .from("task_history")
          .select("id, action_type, field_name, old_value, new_value, changed_by_name, created_at")
          .eq("task_id", taskId)
          .order("created_at", { ascending: false }),
        supabaseClient.from("users").select("id, full_name, email").or("is_active.is.null,is_active.eq.true").order("full_name"),
      ]);
      if (!active) return;
      const userOptions = (usersRes.data ?? []).map((row) => ({
        id: row.id as string,
        name: (row.full_name as string | null) || (row.email as string) || "Unknown",
      }));
      setUsers(userOptions);
      if (auth?.user) {
        const meta = (auth.user.user_metadata || {}) as Record<string, string | undefined>;
        setMe({
          id: auth.user.id,
          name:
            userOptions.find((user) => user.id === auth.user!.id)?.name ||
            [meta.first_name, meta.last_name].filter(Boolean).join(" ") ||
            auth.user.email ||
            "Unknown",
        });
      }
      if (taskRes.error || !taskRes.data) {
        setLoadError(taskRes.error?.message || "Task not found.");
      } else {
        const row = taskRes.data as unknown as Task & { project: Task["project"] | Task["project"][] };
        const project = Array.isArray(row.project) ? row.project[0] ?? null : row.project;
        const loaded = { ...row, project } as Task;
        setTask(loaded);
        setNameDraft(loaded.name);
        setNotesDraft(loaded.content || "");
      }
      setChecklist((checklistRes.data ?? []) as ChecklistItem[]);
      setComments((commentsRes.data ?? []) as Comment[]);
      setHistory((historyRes.data ?? []) as HistoryEntry[]);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [taskId]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const logHistory = useCallback(
    async (action: string, field: string | null, oldValue: string | null, newValue: string | null) => {
      if (!me) return;
      const { data } = await supabaseClient
        .from("task_history")
        .insert({
          task_id: taskId,
          action_type: action,
          field_name: field,
          old_value: oldValue,
          new_value: newValue,
          changed_by_user_id: me.id,
          changed_by_name: me.name,
        })
        .select("id, action_type, field_name, old_value, new_value, changed_by_name, created_at")
        .single();
      if (data) setHistory((items) => [data as HistoryEntry, ...items]);
    },
    [me, taskId],
  );

  /** Save one or more columns, log each change, and keep the parent list in step. */
  async function saveFields(changes: Partial<Task>, log: { field: string; oldValue: string | null; newValue: string | null }[]) {
    if (!task) return false;
    const previous = task;
    const now = new Date().toISOString();
    setTask({ ...task, ...changes, updated_at: now, updated_by_name: me?.name ?? task.updated_by_name });
    setError(null);
    const { error: updateError } = await supabaseClient
      .from("tasks")
      .update({ ...changes, updated_at: now, updated_by_user_id: me?.id ?? null, updated_by_name: me?.name ?? null })
      .eq("id", task.id);
    if (updateError) {
      setTask(previous);
      setError(updateError.message);
      return false;
    }
    for (const entry of log) await logHistory("updated", entry.field, entry.oldValue, entry.newValue);
    setSavedHint("Saved");
    window.setTimeout(() => setSavedHint(null), 1500);
    onSave?.();
    return true;
  }

  async function changeStatus(status: TaskStatus) {
    if (!task || task.status === status) return;
    const ok = await saveFields(
      { status, completed_at: status === "completed" ? new Date().toISOString() : null } as Partial<Task>,
      [{ field: "status", oldValue: task.status, newValue: status }],
    );
    if (!ok) return;
    onStatusChange?.(task.id, status);
    if (status === "completed" && !followUpCreated) setFollowUpOpen(true);
    if (status !== "completed") setFollowUpOpen(false);
  }

  async function saveName() {
    if (!task) return;
    const next = nameDraft.trim();
    if (!next) {
      setNameDraft(task.name);
      return;
    }
    if (next !== task.name) await saveFields({ name: next }, [{ field: "name", oldValue: task.name, newValue: next }]);
  }

  async function saveNotes() {
    if (!task) return;
    const next = notesDraft.trim() || null;
    if ((task.content || null) !== next) await saveFields({ content: next }, [{ field: "content", oldValue: task.content, newValue: next }]);
  }

  async function saveDue(date: string, time: string) {
    if (!task) return;
    const next = date ? (time ? new Date(`${date}T${time}:00`).toISOString() : date) : null;
    if ((task.activity_date || null) !== next) {
      await saveFields({ activity_date: next }, [{ field: "due_date", oldValue: task.activity_date, newValue: next }]);
    }
  }

  async function saveAssignee(userId: string) {
    if (!task) return;
    const name = users.find((user) => user.id === userId)?.name ?? null;
    await saveFields({ assigned_user_id: userId || null, assigned_user_name: name }, [
      { field: "assigned_to", oldValue: task.assigned_user_name, newValue: name },
    ]);
  }

  async function addChecklistItem() {
    const label = newItem.trim();
    if (!label) return;
    const sortOrder = checklist.length ? Math.max(...checklist.map((item) => item.sort_order)) + 1 : 0;
    const { data, error: insertError } = await supabaseClient
      .from("task_checklist_items")
      .insert({ task_id: taskId, label, is_completed: false, sort_order: sortOrder })
      .select("id, label, is_completed, sort_order")
      .single();
    if (insertError || !data) {
      setError(insertError?.message || "Could not add the item.");
      return;
    }
    setChecklist((items) => [...items, data as ChecklistItem]);
    setNewItem("");
    void logHistory("checklist_added", "checklist", null, label);
  }

  async function toggleItem(item: ChecklistItem) {
    setChecklist((items) => items.map((entry) => (entry.id === item.id ? { ...entry, is_completed: !entry.is_completed } : entry)));
    const { error: updateError } = await supabaseClient.from("task_checklist_items").update({ is_completed: !item.is_completed }).eq("id", item.id);
    if (updateError) {
      setChecklist((items) => items.map((entry) => (entry.id === item.id ? item : entry)));
      setError(updateError.message);
    }
  }

  async function renameItem() {
    if (!editingItem) return;
    const label = editingItem.label.trim();
    const original = checklist.find((item) => item.id === editingItem.id);
    setEditingItem(null);
    if (!original || !label || label === original.label) return;
    setChecklist((items) => items.map((item) => (item.id === original.id ? { ...item, label } : item)));
    await supabaseClient.from("task_checklist_items").update({ label }).eq("id", original.id);
  }

  async function deleteItem(item: ChecklistItem) {
    setChecklist((items) => items.filter((entry) => entry.id !== item.id));
    const { error: deleteError } = await supabaseClient.from("task_checklist_items").delete().eq("id", item.id);
    if (deleteError) {
      setChecklist((items) => [...items, item].sort((a, b) => a.sort_order - b.sort_order));
      setError(deleteError.message);
      return;
    }
    void logHistory("checklist_removed", "checklist", item.label, null);
  }

  async function postComment() {
    const body = newComment.trim();
    if (!body || !me) return;
    const { data, error: insertError } = await supabaseClient
      .from("task_comments")
      .insert({ task_id: taskId, author_user_id: me.id, author_name: me.name, body })
      .select("id, body, author_name, created_at")
      .single();
    if (insertError || !data) {
      setError(insertError?.message || "Could not post the comment.");
      return;
    }
    setComments((items) => [...items, data as Comment]);
    setNewComment("");
  }

  const done = task?.status === "completed";
  const due = useMemo(() => dateParts(task?.activity_date ?? null), [task?.activity_date]);
  const checklistDone = checklist.filter((item) => item.is_completed).length;
  const linked = task?.lead_submission_id
    ? { href: `/lms/${task.lead_submission_id}`, label: dealName || "Open deal", kind: "Deal" }
    : task?.project
      ? { href: `/projects/${task.project.id}`, label: task.project.name, kind: "Project" }
      : null;

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex justify-end bg-black/30" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" role="dialog" aria-label="Task">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-3">
          <div className="flex min-w-0 items-center gap-2 text-sm text-slate-500">
            <span className="font-medium text-slate-900">Task</span>
            {linked && (
              <>
                <span className="text-slate-300">/</span>
                <span>{linked.kind}</span>
                <Link href={linked.href} className="max-w-[16rem] truncate font-medium text-brand-olive hover:underline">
                  {linked.label}
                </Link>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {savedHint && <span className="text-xs font-medium text-emerald-600">{savedHint}</span>}
            {task && (
              <button
                type="button"
                onClick={() => void changeStatus(done ? "not_started" : "completed")}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${
                  done ? "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50" : "bg-brand-brown text-white hover:opacity-90"
                }`}
              >
                {done ? (
                  "Reopen"
                ) : (
                  <>
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                      <path d="m5 12 5 5L20 7" />
                    </svg>
                    Mark as done
                  </>
                )}
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-lg p-2 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Close">
              ×
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="space-y-3 px-6 py-6">
              <div className="h-7 w-2/3 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
              <div className="h-40 animate-pulse rounded-xl bg-slate-50" />
            </div>
          ) : loadError || !task ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500">{loadError || "Task not found."}</p>
          ) : (
            <div className="space-y-6 px-6 py-5">
              {/* Title */}
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => void changeStatus(done ? "not_started" : "completed")}
                  aria-label={done ? "Mark as to do" : "Mark as done"}
                  className={`mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                    done ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 text-transparent hover:border-brand-olive hover:text-brand-olive"
                  }`}
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
                    <path d="m5 12 5 5L20 7" />
                  </svg>
                </button>
                <textarea
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                  onBlur={() => void saveName()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                  }}
                  rows={1}
                  aria-label="Task name"
                  className={`field-sizing-content w-full resize-none rounded-lg border border-transparent px-2 py-1 text-xl font-semibold hover:border-slate-200 focus:border-brand-olive focus:outline-none ${
                    done ? "text-slate-400 line-through" : "text-slate-900"
                  }`}
                />
              </div>

              {followUpOpen && (
                <FollowUpTaskForm
                  task={{
                    id: task.id,
                    name: task.name,
                    priority: task.priority,
                    type: task.type,
                    source: task.source,
                    project_id: task.project_id,
                    lead_submission_id: task.lead_submission_id,
                    assigned_user_id: task.assigned_user_id,
                  }}
                  onSkip={() => setFollowUpOpen(false)}
                  onCreated={(id) => {
                    setFollowUpOpen(false);
                    setFollowUpCreated(true);
                    void logHistory("follow_up_created", "follow_up", null, id);
                    onSave?.();
                  }}
                />
              )}
              {followUpCreated && !followUpOpen && (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Follow-up task created. It&apos;s in To Do.</p>
              )}

              {/* Details */}
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-900">Details</h3>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4 py-1">
                  <Row label="Status">
                    <select value={task.status} onChange={(event) => void changeStatus(event.target.value as TaskStatus)} className={FIELD_CLASS}>
                      {STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <Row label="Due">
                    <div className="grid grid-cols-[1fr_8rem] gap-1">
                      <input
                        type="date"
                        value={due.date}
                        onChange={(event) => void saveDue(event.target.value, due.time)}
                        className={FIELD_CLASS}
                        aria-label="Due date"
                      />
                      <input
                        type="time"
                        value={due.time}
                        disabled={!due.date}
                        onChange={(event) => void saveDue(due.date, event.target.value)}
                        className={`${FIELD_CLASS} disabled:opacity-40`}
                        aria-label="Due time"
                      />
                    </div>
                  </Row>
                  <Row label="Priority">
                    <select
                      value={task.priority ?? "medium"}
                      onChange={(event) =>
                        void saveFields({ priority: event.target.value as TaskPriority }, [
                          { field: "priority", oldValue: task.priority, newValue: event.target.value },
                        ])
                      }
                      className={FIELD_CLASS}
                    >
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </Row>
                  <Row label="Assigned to">
                    <select value={task.assigned_user_id ?? ""} onChange={(event) => void saveAssignee(event.target.value)} className={FIELD_CLASS}>
                      <option value="">Unassigned</option>
                      {task.assigned_user_id && !users.some((user) => user.id === task.assigned_user_id) && (
                        <option value={task.assigned_user_id}>{task.assigned_user_name || "Former user"} (inactive)</option>
                      )}
                      {users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <Row label="Type">
                    <select
                      value={task.type ?? "todo"}
                      onChange={(event) => void saveFields({ type: event.target.value }, [{ field: "type", oldValue: task.type, newValue: event.target.value }])}
                      className={FIELD_CLASS}
                    >
                      {TYPE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <Row label="Linked to">
                    {linked ? (
                      <Link href={linked.href} className="block truncate px-2 text-sm font-medium text-brand-olive hover:underline">
                        {linked.kind}: {linked.label}
                      </Link>
                    ) : (
                      <span className="px-2 text-sm text-slate-400">Personal task</span>
                    )}
                  </Row>
                </div>
              </section>

              {/* Notes */}
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-900">Notes</h3>
                <textarea
                  value={notesDraft}
                  onChange={(event) => setNotesDraft(event.target.value)}
                  onBlur={() => void saveNotes()}
                  rows={4}
                  placeholder="Add details, links or context"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
                />
              </section>

              {/* Checklist */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-900">Checklist</h3>
                  {checklist.length > 0 && (
                    <span className="text-xs text-slate-500">
                      {checklistDone} of {checklist.length} done
                    </span>
                  )}
                </div>
                {checklist.length > 0 && (
                  <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-olive transition-all" style={{ width: `${(checklistDone / checklist.length) * 100}%` }} />
                  </div>
                )}
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {checklist.map((item) => (
                    <li key={item.id} className="group flex items-center gap-3 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={item.is_completed}
                        onChange={() => void toggleItem(item)}
                        className="h-4 w-4 shrink-0 rounded border-slate-300 accent-[var(--color-brand-olive)]"
                        aria-label={`Tick ${item.label}`}
                      />
                      {editingItem?.id === item.id ? (
                        <input
                          value={editingItem.label}
                          onChange={(event) => setEditingItem({ id: item.id, label: event.target.value })}
                          onBlur={() => void renameItem()}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                            if (event.key === "Escape") setEditingItem(null);
                          }}
                          autoFocus
                          className="h-8 flex-1 rounded-md border border-brand-olive px-2 text-sm focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingItem({ id: item.id, label: item.label })}
                          className={`flex-1 text-left text-sm ${item.is_completed ? "text-slate-400 line-through" : "text-slate-800"}`}
                        >
                          {item.label}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deleteItem(item)}
                        aria-label={`Remove ${item.label}`}
                        className="text-lg leading-none text-slate-300 opacity-0 hover:text-rose-500 group-hover:opacity-100"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                  <li className="flex items-center gap-3 px-3 py-2">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-400">+</span>
                    <input
                      value={newItem}
                      onChange={(event) => setNewItem(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void addChecklistItem();
                      }}
                      placeholder="Add an item and press Enter"
                      className="h-8 flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                    />
                  </li>
                </ul>
              </section>

              {/* Comments / History */}
              <section>
                <div className="flex gap-1 border-b border-slate-200">
                  {([
                    ["comments", `Comments ${comments.length}`],
                    ["history", "History"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTab(key)}
                      className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
                        tab === key ? "border-brand-olive text-brand-olive" : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {tab === "comments" ? (
                  <div className="space-y-3 pt-3">
                    {comments.length === 0 && <p className="text-sm text-slate-400">No comments yet.</p>}
                    {comments.map((comment) => (
                      <div key={comment.id} className="flex gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-olive-tint text-xs font-bold text-brand-brown">
                          {(comment.author_name || "?").charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-slate-500">
                            <span className="font-semibold text-slate-900">{comment.author_name || "Someone"}</span> · {formatDateTime(comment.created_at)}
                          </p>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-800">{comment.body}</p>
                        </div>
                      </div>
                    ))}
                    <div className="flex items-end gap-2">
                      <textarea
                        value={newComment}
                        onChange={(event) => setNewComment(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.shiftKey) {
                            event.preventDefault();
                            void postComment();
                          }
                        }}
                        rows={2}
                        placeholder="Write a comment. Enter to post, Shift+Enter for a new line"
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-olive focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void postComment()}
                        disabled={!newComment.trim()}
                        className="rounded-full bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
                      >
                        Post
                      </button>
                    </div>
                  </div>
                ) : (
                  <ol className="space-y-3 pt-3">
                    {history.length === 0 && <li className="text-sm text-slate-400">No changes recorded yet.</li>}
                    {history.map((entry) => (
                      <li key={entry.id} className="flex gap-3">
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-sand" />
                        <div>
                          <p className="text-sm text-slate-800">
                            <span className="font-semibold">{entry.changed_by_name || "Someone"}</span> {describeHistory(entry).replace(/^./, (c) => c.toLowerCase())}
                          </p>
                          <p className="text-xs text-slate-400">{formatDateTime(entry.created_at)}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            </div>
          )}
        </div>

        {task && (
          <div className="border-t border-slate-200 px-6 py-3 text-xs text-slate-500">
            Created by {task.created_by_name || "unknown"} on {formatDateTime(task.created_at)}
            {task.updated_by_name && task.updated_at ? ` · Last updated by ${task.updated_by_name}, ${formatDateTime(task.updated_at)}` : ""}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
