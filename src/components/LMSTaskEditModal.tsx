"use client";

import { useState, type FormEvent } from "react";
import Dialog, { dialogError, dialogInput, dialogLabel, dialogPrimary, dialogSecondary, dialogTextarea } from "@/components/ui/Dialog";
import { supabaseClient } from "@/lib/supabaseClient";
import TimeField from "@/components/TimeField";

type TaskStatus = "not_started" | "in_progress" | "completed";
type TaskPriority = "low" | "medium" | "high";

type LMSUser = {
  id: string;
  full_name: string | null;
  email: string;
};

type LMSTask = {
  id: string;
  name: string;
  content: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  type: string;
  activity_date: string | null;
  assigned_user_id: string | null;
};

type LMSTaskEditModalProps = {
  task: LMSTask;
  users: LMSUser[];
  onClose: () => void;
  onSave: () => Promise<void> | void;
};

const TASK_TYPES = [
  ["todo", "To do"],
  ["email", "Email"],
  ["call", "Call"],
  ["whatsapp", "WhatsApp"],
  ["online_meeting", "Online Meeting"],
  ["in_person_meeting", "In-person Meeting"],
  ["lunch", "Lunch"],
  ["deadline", "Deadline"],
] as const;

function activityDateParts(value: string | null) {
  if (!value) return { date: "", time: "10:00" };
  const activityDate = new Date(value);
  if (Number.isNaN(activityDate.getTime())) {
    return { date: "", time: "10:00" };
  }
  const year = activityDate.getFullYear();
  const month = String(activityDate.getMonth() + 1).padStart(2, "0");
  const day = String(activityDate.getDate()).padStart(2, "0");
  const hours = String(activityDate.getHours()).padStart(2, "0");
  const minutes = String(activityDate.getMinutes()).padStart(2, "0");
  return { date: `${year}-${month}-${day}`, time: `${hours}:${minutes}` };
}

export default function LMSTaskEditModal({
  task,
  users,
  onClose,
  onSave,
}: LMSTaskEditModalProps) {
  const due = activityDateParts(task.activity_date);
  const [taskType, setTaskType] = useState(task.type);
  const [status, setStatus] = useState<"in_progress" | "completed">(
    task.status === "completed" ? "completed" : "in_progress",
  );
  const [name, setName] = useState(task.name);
  const [assigneeId, setAssigneeId] = useState(task.assigned_user_id || "");
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [dueDate, setDueDate] = useState(due.date);
  const [dueTime, setDueTime] = useState(due.time);
  const [notes, setNotes] = useState(task.content || "");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Task name is required.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const { data: authData } = await supabaseClient.auth.getUser();
      const authUser = authData.user;
      if (!authUser) throw new Error("You need to be signed in.");

      const metadata = authUser.user_metadata as Record<string, unknown>;
      const editorName =
        [metadata.first_name, metadata.last_name]
          .filter((value): value is string => typeof value === "string" && Boolean(value))
          .join(" ") ||
        authUser.email ||
        "Unknown";
      const assignee = users.find((user) => user.id === assigneeId);
      const assignedUserName = assignee?.full_name || assignee?.email || null;
      const activityDate = dueDate
        ? new Date(`${dueDate}T${dueTime || "10:00"}:00`).toISOString()
        : null;

      const { error: updateError } = await supabaseClient
        .from("tasks")
        .update({
          name: name.trim(),
          content: notes.trim() || null,
          type: taskType,
          status,
          priority,
          activity_date: activityDate,
          assigned_user_id: assigneeId || null,
          assigned_user_name: assignedUserName,
          updated_at: new Date().toISOString(),
          updated_by_user_id: authUser.id,
          updated_by_name: editorName,
        })
        .eq("id", task.id);

      if (updateError) throw updateError;
      await onSave();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save task.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteTask() {
    setDeleting(true);
    setError("");
    try {
      const { data } = await supabaseClient.auth.getSession();
      const response = await fetch("/api/lms", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ action: "delete_task", taskId: task.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Unable to delete the task.");
      await onSave();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete the task.");
      setDeleting(false);
    }
  }

  return (
    <Dialog title="Edit task" subtitle={task.name} onClose={onClose}>
      <form onSubmit={saveTask} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={dialogLabel}>Type</span>
            <select value={taskType} onChange={(event) => setTaskType(event.target.value)} className={dialogInput}>
              {TASK_TYPES.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={dialogLabel}>Status</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as "in_progress" | "completed")} className={dialogInput}>
              <option value="in_progress">Active</option>
              <option value="completed">Completed</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className={dialogLabel}>Name</span>
          <input required value={name} onChange={(event) => setName(event.target.value)} className={dialogInput} />
        </label>
        <div>
          <span className={dialogLabel}>Due</span>
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <input aria-label="Due date" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={dialogInput} />
            <TimeField ariaLabel="Due time" value={dueTime} onChange={setDueTime} className={dialogInput} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={dialogLabel}>Assign to</span>
            <select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} className={dialogInput}>
              <option value="">Unassigned</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>{user.full_name || user.email}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={dialogLabel}>Priority</span>
            <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)} className={dialogInput}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className={dialogLabel}>Notes</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} className={dialogTextarea} />
        </label>
        {error && <p role="alert" className={dialogError}>{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {confirmDelete ? (
            <span className="flex items-center gap-3 text-sm">
              <span className="text-slate-600">Delete this task?</span>
              <button type="button" disabled={deleting} onClick={() => void deleteTask()} className="font-semibold text-rose-600 hover:underline disabled:opacity-50">
                {deleting ? "Deleting…" : "Delete"}
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="font-semibold text-slate-600 hover:underline">
                Keep
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-semibold text-slate-500 hover:text-rose-600">
              Delete task
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={dialogSecondary}>Cancel</button>
            <button disabled={saving} className={dialogPrimary}>{saving ? "Saving…" : "Save task"}</button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
