/**
 * Creatives (Production > Creatives) shows every client's social media posts plus the creative requests made by the team.
 * A request is stored in its service's own database:
 *   Social Media          -> social_posts (starts in Production), the brief in social_posts.creative_brief
 *   Performance Marketing -> ad_creatives
 *   Branding, Website Assets and App Assets -> branding_requests (request_type)
 * New requests are Performance Marketing, Branding, Website Assets or App Assets (Social Media posts are made in the
 * Social Media calendar). A request starts Open; the approvers approve it (choosing who creates it) or reject it.
 */

export type CreativeKind = "social" | "ad" | "branding";
export type CreativeType = "social_media" | "performance_marketing" | "branding" | "website_assets" | "app_assets";

/** Statuses a request can have: Open (submitted), Approved, In Progress, Completed, Rejected. */
export type RequestStatus = "open" | "approved" | "in_progress" | "completed" | "rejected";

/** Social Media workflow statuses, plus the request statuses. */
export type CreativeStatus = "production" | "creatives_approval" | "creative_approval" | "captions" | "final_approval" | "for_publishing" | "published" | RequestStatus;

export const CREATIVE_STATUSES: { value: CreativeStatus; label: string; dot: string; count: string; ring: string; card: string; pill: string }[] = [
  { value: "production", label: "Shoot", dot: "bg-orange-500", count: "bg-orange-100 text-orange-700", ring: "border-orange-300 ring-orange-300", card: "border-orange-200 bg-orange-50", pill: "bg-orange-50 text-orange-700 ring-orange-200" },
  { value: "creatives_approval", label: "Designing/Editing", dot: "bg-blue-500", count: "bg-blue-100 text-blue-700", ring: "border-blue-300 ring-blue-300", card: "border-blue-200 bg-blue-50", pill: "bg-blue-50 text-blue-700 ring-blue-200" },
  { value: "creative_approval", label: "Creative Approval", dot: "bg-amber-500", count: "bg-amber-100 text-amber-700", ring: "border-amber-300 ring-amber-300", card: "border-amber-200 bg-amber-50", pill: "bg-amber-50 text-amber-700 ring-amber-200" },
  { value: "captions", label: "Copywriting", dot: "bg-slate-500", count: "bg-slate-100 text-slate-700", ring: "border-slate-300 ring-slate-300", card: "border-slate-200 bg-slate-50", pill: "bg-slate-50 text-slate-700 ring-slate-200" },
  { value: "final_approval", label: "Client Approval", dot: "bg-purple-500", count: "bg-purple-100 text-purple-700", ring: "border-purple-300 ring-purple-300", card: "border-purple-200 bg-purple-50", pill: "bg-purple-50 text-purple-700 ring-purple-200" },
  { value: "for_publishing", label: "Scheduled", dot: "bg-green-500", count: "bg-green-100 text-green-700", ring: "border-green-300 ring-green-300", card: "border-green-200 bg-green-50", pill: "bg-green-50 text-green-700 ring-green-200" },
  { value: "published", label: "Live", dot: "bg-emerald-500", count: "bg-emerald-100 text-emerald-700", ring: "border-emerald-300 ring-emerald-300", card: "border-emerald-200 bg-emerald-50", pill: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  { value: "completed", label: "Completed", dot: "bg-teal-500", count: "bg-teal-100 text-teal-700", ring: "border-teal-300 ring-teal-300", card: "border-teal-200 bg-teal-50", pill: "bg-teal-50 text-teal-700 ring-teal-200" },
  { value: "open", label: "Open", dot: "bg-sky-500", count: "bg-sky-100 text-sky-700", ring: "border-sky-300 ring-sky-300", card: "border-sky-200 bg-sky-50", pill: "bg-blue-50 text-blue-700 ring-blue-200" },
  { value: "approved", label: "Approved", dot: "bg-green-500", count: "bg-green-100 text-green-700", ring: "border-green-300 ring-green-300", card: "border-green-200 bg-green-50", pill: "bg-green-50 text-green-700 ring-green-200" },
  { value: "in_progress", label: "In Progress", dot: "bg-amber-500", count: "bg-amber-100 text-amber-700", ring: "border-amber-300 ring-amber-300", card: "border-amber-200 bg-amber-50", pill: "bg-amber-50 text-amber-800 ring-amber-200" },
  { value: "rejected", label: "Rejected", dot: "bg-rose-500", count: "bg-rose-100 text-rose-700", ring: "border-rose-300 ring-rose-300", card: "border-rose-200 bg-rose-50", pill: "bg-rose-50 text-rose-700 ring-rose-200" },
];

export const REQUEST_STATUSES: RequestStatus[] = ["open", "approved", "in_progress", "completed", "rejected"];
/** Request statuses that belong on the client's creative calendar (approved work). */
export const CALENDAR_REQUEST_STATUSES: RequestStatus[] = ["approved", "in_progress", "completed"];

/** Finished: no longer counted as open. */
export const DONE_STATUSES: CreativeStatus[] = ["published", "completed", "rejected"];

export const CREATIVE_TYPES: { value: CreativeType; kind: CreativeKind; label: string; dot: string; projectType: string; noun: string; prefix: string }[] = [
  { value: "social_media", kind: "social", label: "Social Media", dot: "bg-pink-500", projectType: "social_media_seo", noun: "Social media post", prefix: "SM" },
  { value: "performance_marketing", kind: "ad", label: "Performance Marketing", dot: "bg-orange-500", projectType: "performance_marketing", noun: "Ad creation", prefix: "AD" },
  { value: "branding", kind: "branding", label: "Branding", dot: "bg-amber-500", projectType: "brand_development", noun: "Branding", prefix: "BR" },
  { value: "website_assets", kind: "branding", label: "Website Assets", dot: "bg-cyan-500", projectType: "web_design", noun: "Website assets", prefix: "WA" },
  { value: "app_assets", kind: "branding", label: "App Assets", dot: "bg-indigo-500", projectType: "app_design", noun: "App assets", prefix: "AP" },
];

/** The types a new request can be (Social Media posts are made in the Social Media calendar). */
export const REQUEST_TYPES = CREATIVE_TYPES.filter((type) => type.value !== "social_media");

/** Project types whose clients appear under Creatives. */
export const CREATIVE_PROJECT_TYPES = CREATIVE_TYPES.map((type) => type.projectType);

/** Who is notified when a new creative request is added (Raven Peralta, Content Production & Traffic Coordinator). */

export const REQUEST_TABLE: Record<Exclude<CreativeKind, "social">, "ad_creatives" | "branding_requests"> = { ad: "ad_creatives", branding: "branding_requests" };

export function creativeStatusMeta(value: string | null | undefined) {
  return CREATIVE_STATUSES.find((status) => status.value === value) ?? CREATIVE_STATUSES[0];
}

export function creativeTypeMeta(value: string | null | undefined) {
  return CREATIVE_TYPES.find((type) => type.value === value) ?? CREATIVE_TYPES.find((type) => type.kind === value) ?? CREATIVE_TYPES[0];
}

/** Who approves or rejects a request of this type, as a project team role: Content Creation for Performance Marketing, the Creative Team Lead for the rest. */
export function approverRole(type: CreativeType) {
  return type === "performance_marketing" ? "content_creator_ids" : "creative_team_lead_ids";
}

/** Website and App projects only count for Creatives while they are running (not Completed or Cancelled). */
const RUNNING_ONLY = ["web_design", "app_design"];

/** The creative types a project covers, from its project types (and its status, for Website and App projects). */
export function creativeTypesForProject(projectTypes: string[], status?: string | null) {
  const finished = status === "Completed" || status === "Cancelled";
  return CREATIVE_TYPES.filter((type) => projectTypes.includes(type.projectType) && !(finished && RUNNING_ONLY.includes(type.projectType))).map((type) => type.value);
}

/** The brief saved with every request. */
export type CreativeBrief = {
  project_id?: string | null;
  owner_id?: string | null;
  /** Who made the request (social requests keep it in the brief). */
  created_by_user_id?: string | null;
  draft_due?: string | null;
  purpose?: string | null;
  target_audience?: string | null;
  has_guidelines?: "yes" | "no" | null;
  guidelines_link?: string | null;
  guideline_strictness?: "strict" | "some" | "free" | null;
  key_message?: string | null;
  desired_reaction?: string | null;
  tone_of_voice?: string | null;
  mood?: string | null;
  inspiration?: string | null;
  what_we_like?: string | null;
  content_info?: string | null;
  must_include_avoid?: string | null;
  deliverables?: string | null;
  specs?: string | null;
  cta?: string | null;
  /** Specs: formats and how many of each. */
  spec_items?: { format: string; quantity: number }[] | null;
  /** Peg / Inspiration: reference links. */
  inspiration_links?: string[] | null;
};

/** Formats to choose under Specs: the Social Media post formats plus Brand Book. */
export const SPEC_FORMATS = [
  "Reel (9:16)",
  "Reel (9:16) + Story (9:16)",
  "Static Post (4:5)",
  "Static Post (4:5) + Story (9:16)",
  "Story (9:16)",
  "Carousel Post (4:5)",
  "Long-Form Video (16:9)",
  "Brand Book",
];

export function specsText(items: { format: string; quantity: number }[] | null | undefined) {
  return (items ?? []).map((item) => `${item.quantity} x ${item.format}`).join(", ");
}

/** A social post, ad creative or branding request, shaped the same for calendars and lists. */
export type CreativeItem = {
  key: string;
  kind: CreativeKind;
  /** Social Media, Performance Marketing, Branding, Website Assets or App Assets. */
  type: CreativeType;
  /** Requests: where an approved request is in the creative flow (Shoot to Live). */
  stage?: CreativeStatus | null;
  id: string;
  title: string;
  status: CreativeStatus;
  /** yyyy-mm-dd: the post date, or the request's final deadline. */
  date: string | null;
  companyId: string | null;
  companyName: string;
  companyLogo: string | null;
  projectId: string | null;
  projectName: string | null;
  /** Social posts: the client's Social Media calendar. */
  socialProjectId: string | null;
  /** Made through Add request (always true for ad creatives and branding requests). */
  isRequest: boolean;
  reference: string | null;
  ownerId: string | null;
  draftDue: string | null;
  contentType: string | null;
  brief: CreativeBrief | null;
  raw: Record<string, unknown>;
};

export const SOCIAL_POST_SELECT = `
  id, project_id, platforms, subject, caption, media_urls, scheduled_date, scheduled_time,
  status, workflow_status, hashtags, post_type, content_type, image_asset_url, video_url,
  first_comment, shoot_status, shoot_date, shoot_time, shoot_count, requires_shoot, shoot_hours, raw_assets_link, shoot_notes,
  creative_notes, danote_board_id, platform_budgets, published_urls, assigned_creative_ids, created_at, creative_brief,
  project:social_projects!inner(id, name, brand_color, status, service, company_id, company:companies(id, name, logo_url))`;

export const REQUEST_SELECT = "*, company:companies(id, name, logo_url), project:projects(id, name)";

function one<T>(value: unknown): T | null {
  return ((Array.isArray(value) ? value[0] : value) as T | null) ?? null;
}

export function socialPostToItem(row: Record<string, unknown>): CreativeItem {
  const project = one<{ id: string; name: string; company_id: string | null; company: unknown }>(row.project);
  const company = one<{ id: string; name: string; logo_url: string | null }>(project?.company);
  const brief = (row.creative_brief as CreativeBrief | null) ?? null;
  const workflow = row.workflow_status as string | null;
  return {
    key: `social:${row.id as string}`,
    kind: "social",
    type: "social_media",
    id: row.id as string,
    title: (row.subject as string | null) || (row.caption as string | null) || "Untitled post",
    status: !workflow || workflow === "new" ? "production" : (workflow as CreativeStatus),
    date: (row.scheduled_date as string | null)?.slice(0, 10) ?? null,
    companyId: company?.id ?? project?.company_id ?? null,
    companyName: company?.name ?? project?.name ?? "Client",
    companyLogo: company?.logo_url ?? null,
    projectId: brief?.project_id ?? null,
    projectName: null,
    socialProjectId: project?.id ?? null,
    isRequest: Boolean(brief),
    reference: null,
    ownerId: brief?.owner_id ?? null,
    draftDue: brief?.draft_due ?? null,
    contentType: (row.content_type as string | null) ?? null,
    brief,
    raw: row,
  };
}

export function requestToItem(kind: "ad" | "branding", row: Record<string, unknown>): CreativeItem {
  const company = one<{ id: string; name: string; logo_url: string | null }>(row.company);
  const project = one<{ id: string; name: string }>(row.project);
  const type: CreativeType = kind === "ad" ? "performance_marketing" : ((row.request_type as CreativeType | null) ?? "branding");
  return {
    key: `${kind}:${row.id as string}`,
    kind,
    type,
    id: row.id as string,
    title: row.title as string,
    status: row.status as CreativeStatus,
    date: (row.final_due as string | null) ?? null,
    companyId: row.company_id as string,
    companyName: company?.name ?? "Client",
    companyLogo: company?.logo_url ?? null,
    projectId: row.project_id as string,
    projectName: project?.name ?? null,
    socialProjectId: null,
    isRequest: true,
    reference: `${creativeTypeMeta(type).prefix}-${String(row.req_no).padStart(4, "0")}`,
    stage: (row.stage as CreativeStatus | null) ?? "production",
    ownerId: (row.owner_id as string | null) ?? null,
    draftDue: (row.draft_due as string | null) ?? null,
    contentType: null,
    brief: (row.brief as CreativeBrief | null) ?? {},
    raw: row,
  };
}

export function todayKey() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

/** A request past its final deadline that is not finished. Planned social posts are never overdue. */
export function isCreativeOverdue(item: Pick<CreativeItem, "status" | "date" | "isRequest">) {
  if (!item.isRequest || !item.date || DONE_STATUSES.includes(item.status)) return false;
  return item.date < todayKey();
}

export function formatCreativeDate(value: string | null | undefined) {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export type CreativeClientStatus = "active" | "paused" | "completed";

/** Two-week period used by the calendars: today up to the Sunday two weeks out (same as Social Media). */
export function creativePeriod() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = start.getDay();
  const end = new Date(start);
  end.setDate(start.getDate() + (day === 0 ? 14 : 14 - day));
  const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return { start, end, startKey: key(start), endKey: key(end) };
}

export const GUIDELINE_STRICTNESS: { value: "strict" | "some" | "free"; label: string }[] = [
  { value: "strict", label: "Follow strictly" },
  { value: "some", label: "Some flexibility" },
  { value: "free", label: "Free to explore" },
];

/** Brief sections and fields, in the order of the Creative Request Brief sheet. */
export type BriefField = { key: keyof CreativeBrief; label: string; hint: string; kind?: "text" | "links" | "specs" };

export const BRIEF_SECTIONS: { title: string; fields: BriefField[] }[] = [
  {
    title: "Request",
    fields: [
      { key: "purpose", label: "Purpose / Goal", hint: "Why are we creating this? What should it achieve?" },
      { key: "target_audience", label: "Target audience", hint: "Who are we speaking to?" },
    ],
  },
  {
    title: "Message",
    fields: [
      { key: "key_message", label: "Key message", hint: "What is the ONE main thing we need to communicate?" },
      { key: "desired_reaction", label: "Desired reaction", hint: "What should people think, feel or do after seeing it?" },
      { key: "tone_of_voice", label: "Tone of voice", hint: "How should the communication sound?" },
    ],
  },
  {
    title: "Creative",
    fields: [
      { key: "mood", label: "Mood / Aesthetic", hint: "How should it feel visually?" },
      { key: "inspiration", label: "Peg / Inspiration", hint: "Reference links, if any. Use + to add another.", kind: "links" },
      { key: "what_we_like", label: "What we like about it", hint: "What specifically should Creative take from the reference?" },
    ],
  },
  {
    title: "Content",
    fields: [
      { key: "content_info", label: "Content / Information", hint: "What copy, products, services, pages or information must be included?" },
      { key: "must_include_avoid", label: "Must include / avoid", hint: "Any mandatory elements, restrictions or client requests?" },
    ],
  },
  {
    title: "Output",
    fields: [
      { key: "deliverables", label: "Deliverables", hint: "What needs to be delivered?" },
      { key: "specs", label: "Specs / Platform", hint: "Choose the formats and how many of each.", kind: "specs" },
      { key: "cta", label: "CTA", hint: "What action should the audience take, if applicable?" },
    ],
  },
];

/** Plain-text brief for a social post's creative notes, so the Social Media team sees it in the post. */
export function briefAsNotes(brief: CreativeBrief, ownerName: string | null) {
  const lines: string[] = ["Creative request brief"];
  if (ownerName) lines.push(`Request owner: ${ownerName}`);
  if (brief.draft_due) lines.push(`First draft due: ${formatCreativeDate(brief.draft_due)}`);
  if (brief.has_guidelines) lines.push(`Existing brand guidelines: ${brief.has_guidelines === "yes" ? "Yes" : "No"}`);
  if (brief.guidelines_link) lines.push(`Brand guidelines / Assets: ${brief.guidelines_link}`);
  if (brief.guideline_strictness) lines.push(`How strict: ${GUIDELINE_STRICTNESS.find((option) => option.value === brief.guideline_strictness)?.label}`);
  BRIEF_SECTIONS.forEach((section) =>
    section.fields.forEach((field) => {
      if (field.kind === "links") {
        const links = brief.inspiration_links?.filter(Boolean) ?? [];
        if (links.length) lines.push(`${field.label}: ${links.join(" , ")}`);
        else if (brief.inspiration?.trim()) lines.push(`${field.label}: ${brief.inspiration.trim()}`);
        return;
      }
      if (field.kind === "specs") {
        const text = specsText(brief.spec_items) || brief.specs?.trim();
        if (text) lines.push(`${field.label}: ${text}`);
        return;
      }
      const value = brief[field.key];
      if (typeof value === "string" && value.trim()) lines.push(`${field.label}: ${value.trim()}`);
    }),
  );
  return lines.join("\n");
}
