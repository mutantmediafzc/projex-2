import type { NotificationItem } from "@/lib/notifications";

/** Which kind of notification this is, from its source and, within a source, its title. */
type Kind =
  | "meeting"
  | "post"
  | "report"
  | "article"
  | "press"
  | "live"
  | "alert"
  | "email"
  | "reply"
  | "brief"
  | "document"
  | "creative"
  | "invoice"
  | "expense"
  | "deal"
  | "leave"
  | "equipment"
  | "task";

function kindOf(item: Pick<NotificationItem, "source" | "name">): Kind {
  const name = (item.name ?? "").toLowerCase();
  switch (item.source) {
    case "meeting":
      return "meeting";
    case "social_workflow":
      return /report/.test(name) ? "report" : "post";
    case "seo_workflow":
      if (/not live|isn't live|failed/.test(name)) return "alert";
      if (/live on the website|share .*article/.test(name)) return "live";
      if (/report/.test(name)) return "report";
      if (/press release|\bpr\b/.test(name)) return "press";
      return "article";
    case "email_workflow":
      return "email";
    case "client_feedback":
      return "reply";
    case "brand_briefing":
      return "brief";
    case "document":
    case "document_request":
      return "document";
    case "creative":
      return "creative";
    case "invoice":
      return "invoice";
    case "expense":
      return "expense";
    case "deal":
      return "deal";
    case "leave":
      return "leave";
    case "equipment":
      return "equipment";
    default:
      return "task";
  }
}

// Cream palette tints: one colour family per area, so the list scans at a glance.
const STYLE: Record<Kind, string> = {
  meeting: "bg-sky-100 text-sky-700",
  post: "bg-pink-100 text-pink-700",
  report: "bg-brand-olive-tint text-brand-olive",
  article: "bg-amber-100 text-amber-800",
  press: "bg-rose-100 text-rose-700",
  live: "bg-green-100 text-green-700",
  alert: "bg-rose-100 text-rose-700",
  email: "bg-indigo-100 text-indigo-700",
  reply: "bg-violet-100 text-violet-700",
  brief: "bg-teal-100 text-teal-700",
  document: "bg-slate-100 text-slate-700",
  creative: "bg-fuchsia-100 text-fuchsia-700",
  invoice: "bg-emerald-100 text-emerald-700",
  expense: "bg-orange-100 text-orange-700",
  deal: "bg-yellow-100 text-yellow-800",
  leave: "bg-cyan-100 text-cyan-700",
  equipment: "bg-stone-200 text-stone-700",
  task: "bg-brand-cream text-brand-brown",
};

const LABEL: Record<Kind, string> = {
  meeting: "Meeting",
  post: "Social media post",
  report: "Report",
  article: "SEO & GEO article",
  press: "Press release",
  live: "Live on the website",
  alert: "Needs attention",
  email: "Email & WhatsApp",
  reply: "Client reply",
  brief: "Brand briefing",
  document: "Document",
  creative: "Creative request",
  invoice: "Quotes & invoices",
  expense: "Expense",
  deal: "Deal",
  leave: "Leave",
  equipment: "Equipment",
  task: "Task",
};

function Glyph({ kind }: { kind: Kind }) {
  switch (kind) {
    case "meeting":
      return (
        <>
          <rect x="3" y="4" width="18" height="17" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18M12 14v3l2 1" />
        </>
      );
    case "post":
      return (
        <>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <circle cx="12" cy="12" r="4" />
          <path d="M17.5 6.5h.01" />
        </>
      );
    case "report":
      return <path d="M3 3v18h18M7 15l4-4 3 3 6-6" />;
    case "article":
      return (
        <>
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <path d="M14 3v6h6M8 13h8M8 17h5" />
        </>
      );
    case "press":
      return <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />;
    case "live":
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </>
      );
    case "alert":
      return <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01" />;
    case "email":
      return (
        <>
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m22 6-10 7L2 6" />
        </>
      );
    case "reply":
      return <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />;
    case "brief":
      return (
        <>
          <rect x="8" y="2" width="8" height="4" rx="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h4" />
        </>
      );
    case "document":
      return (
        <>
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <path d="M14 3v6h6" />
        </>
      );
    case "creative":
      return (
        <>
          <path d="M12 22a10 10 0 1 1 10-10c0 2.8-2.2 3-4 3h-2a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 22z" />
          <circle cx="7.5" cy="10.5" r="1" />
          <circle cx="12" cy="7" r="1" />
          <circle cx="16.5" cy="10.5" r="1" />
        </>
      );
    case "invoice":
      return <path d="M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2-3-2zM8 8h8M8 12h8M8 16h5" />;
    case "expense":
      return (
        <>
          <path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15v14H5a2 2 0 0 1-2-2V5" />
          <path d="M16 14h.01" />
        </>
      );
    case "deal":
      return <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />;
    case "leave":
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </>
      );
    case "equipment":
      return (
        <>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M2 20h20" />
        </>
      );
    default:
      return <path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />;
  }
}

/** A round icon showing what a notification is about (meeting, post, article, invoice...), with the unread dot on it. */
export default function NotificationIcon({ item, unread, size = "md" }: { item: Pick<NotificationItem, "source" | "name">; unread?: boolean; size?: "sm" | "md" }) {
  const kind = kindOf(item);
  const box = size === "sm" ? "h-8 w-8" : "h-9 w-9";
  return (
    <span className={`relative flex ${box} shrink-0 items-center justify-center rounded-full ${STYLE[kind]}`} title={LABEL[kind]} aria-label={LABEL[kind]}>
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <Glyph kind={kind} />
      </svg>
      {unread && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" aria-label="Unread" />}
    </span>
  );
}
