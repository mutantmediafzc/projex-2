/**
 * Project statuses: New, Ongoing, Paused, Completed, Cancelled.
 * Older records used a longer pipeline; LEGACY_PROJECT_STATUS maps those values
 * (see supabase/migrations/20261219_simplify_project_statuses.sql).
 */
export const PROJECT_STATUSES = ["New", "Ongoing", "Paused", "Completed", "Cancelled"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const DEFAULT_PROJECT_STATUS: ProjectStatus = "New";

export const LEGACY_PROJECT_STATUS: Record<string, ProjectStatus> = {
  "New Lead": "New",
  Processed: "New",
  Discovery: "New",
  Proposal: "New",
  Quotation: "New",
  Invoice: "Ongoing",
  "Project Started": "Ongoing",
  "Project Ongoing": "Ongoing",
  "Project Delivered": "Completed",
  "Project Lost": "Cancelled",
};

/** Any stored value (current or legacy) as one of the statuses, or null. */
export function normaliseProjectStatus(value: string | null | undefined): ProjectStatus | null {
  if (!value) return null;
  if ((PROJECT_STATUSES as readonly string[]).includes(value)) return value as ProjectStatus;
  return LEGACY_PROJECT_STATUS[value] ?? null;
}

/** Pill colours. Uses hues that globals.css does not re-map to the brand palette. */
export function projectStatusPill(value: string | null | undefined): string {
  switch (normaliseProjectStatus(value)) {
    case "New":
      return "bg-blue-50 text-blue-700 ring-blue-200";
    case "Ongoing":
      return "bg-amber-50 text-amber-800 ring-amber-200";
    case "Paused":
      return "bg-zinc-100 text-zinc-700 ring-zinc-300";
    case "Completed":
      return "bg-green-50 text-green-700 ring-green-200";
    case "Cancelled":
      return "bg-rose-50 text-rose-700 ring-rose-200";
    default:
      return "bg-slate-100 text-slate-500 ring-slate-200";
  }
}
