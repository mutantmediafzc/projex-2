/** Notifications are tasks assigned to the signed-in user (tasks.assigned_user_id), except tasks on deals and done tasks; read = assigned_read_at set. */

export type NotificationItem = {
  id: string;
  name: string;
  content: string | null;
  status: "not_started" | "in_progress" | "completed";
  priority: "low" | "medium" | "high" | null;
  source: string | null;
  created_at: string;
  assigned_read_at: string | null;
  created_by_name: string | null;
  project_id: string | null;
  patient_id: string | null;
  lead_submission_id: string | null;
  project: { id: string; name: string } | null;
  link: string | null;
  image_url: string | null;
};

export const NOTIFICATION_SELECT =
  "id, name, content, status, priority, source, created_at, assigned_read_at, created_by_name, project_id, patient_id, lead_submission_id, link, image_url, project:projects(id, name)";

export function normaliseNotification(row: Record<string, unknown>): NotificationItem {
  const project = Array.isArray(row.project) ? row.project[0] : row.project;
  return { ...(row as unknown as NotificationItem), project: (project as NotificationItem["project"]) ?? null };
}

export function notificationHref(item: NotificationItem): string {
  if (item.link) return item.link;
  if (item.lead_submission_id) return `/lms/${item.lead_submission_id}`;
  if (item.source === "document_request") return item.name === "New document request" ? "/request-documents?tab=approvals" : "/request-documents";
  if (item.source === "equipment") return item.name === "New equipment request" ? "/equipment?tab=requests" : "/equipment";
  if (item.source === "leave") return item.name.startsWith("New ") ? "/leaves?tab=approvals" : "/leaves?tab=overview";
  if (item.project_id) {
    const mode = item.source === "admin" ? "admin" : "operations";
    return `/projects/${item.project_id}?mode=${mode}&tab=${mode === "admin" ? "cockpit" : "tasks"}`;
  }
  if (item.patient_id) return `/patients/${item.patient_id}?mode=crm&tab=tasks`;
  if (item.source === "social_workflow") return "/social-media";
  if (item.source === "brand_briefing") return "/brand-briefing-form?tab=briefs";
  return "/todo";
}

/** A button shown on the notification itself, e.g. "Create invoice" on a new quotation. */
export function notificationAction(item: NotificationItem): { label: string; href: string } | null {
  if (item.source === "deal" && item.name === "Deal won" && item.link) {
    const companyId = new URL(item.link, "https://cream.local").searchParams.get("company");
    if (companyId) return { label: "Create SOW & MOA", href: `/companies/${companyId}` };
  }
  if (item.source === "invoice" && item.name === "New quotation" && item.link) {
    const quoteId = new URL(item.link, "https://cream.local").searchParams.get("quote");
    if (quoteId) return { label: "Create invoice", href: `/financials/quotations?createInvoice=${quoteId}` };
  }
  return null;
}

export function relativeTime(value: string): string {
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export const SOURCE_LABELS: Record<string, string> = {
  operations: "Project",
  admin: "Admin",
  social_workflow: "Social Media",
  leave: "Leave",
  document_request: "Document request",
  seo_workflow: "SEO & GEO",
  email_workflow: "Email & WhatsApp",
  client_feedback: "Client reply",
  brand_briefing: "Brand briefing",
  document: "Document",
  creative: "Creative request",
  equipment: "Equipment",
  invoice: "Quotes & invoices",
  expense: "Expenses",
  deal: "Deals",
  meeting: "Calendar",
};

let audioContext: AudioContext | null = null;

/** Browsers only allow sound after the person has interacted with the page, so the context is unlocked on the first click or key press. */
export function unlockNotificationSound() {
  if (typeof window === "undefined" || audioContext) return;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  try {
    audioContext = new Ctor();
  } catch {
    audioContext = null;
  }
}

/** A short two-note bell, made in the browser so no sound file is needed. */
export function playDing() {
  const context = audioContext;
  if (!context) return;
  try {
    if (context.state === "suspended") void context.resume();
    const start = context.currentTime + 0.01;
    [
      { freq: 1318.5, at: 0, length: 0.5 },
      { freq: 1760, at: 0.12, length: 0.7 },
    ].forEach(({ freq, at, length }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(0.18, start + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + at);
      oscillator.stop(start + at + length + 0.05);
    });
  } catch {
    // Sound is a nice-to-have; ignore audio errors.
  }
}

/** Tells the server an article or campaign changed status, so Content Approval can notify the approvers. Fire and forget. */
export async function notifyContentStatus(kind: "seo" | "email", itemId: string) {
  try {
    const { supabaseClient } = await import("@/lib/supabaseClient");
    const { data } = await supabaseClient.auth.getSession();
    await fetch("/api/content/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify({ kind, itemId }),
    });
  } catch {
    // A missed notification should never block saving.
  }
}
