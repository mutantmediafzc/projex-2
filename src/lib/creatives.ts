/** Creative requests (Production > Creatives), stored in public.creative_briefs. */

export type CreativeStatus = "production" | "creative_development" | "creative_approval" | "final_approval" | "completed";
export type CreativeType = "branding" | "social_media" | "performance_marketing";

export type CreativeRequest = {
  id: string;
  req_no: number;
  company_id: string;
  project_id: string | null;
  request_type: CreativeType;
  status: CreativeStatus;
  title: string;
  purpose: string | null;
  target_audience: string | null;
  has_guidelines: "yes" | "no" | null;
  guidelines_link: string | null;
  guideline_strictness: "strict" | "some" | "free" | null;
  key_message: string | null;
  desired_reaction: string | null;
  tone_of_voice: string | null;
  mood: string | null;
  inspiration: string | null;
  what_we_like: string | null;
  content_info: string | null;
  must_include_avoid: string | null;
  deliverables: string | null;
  specs: string | null;
  cta: string | null;
  draft_due: string | null;
  final_due: string;
  owner_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  company?: { id: string; name: string; logo_url: string | null } | null;
  project?: { id: string; name: string } | null;
};

/** Who is notified when a new creative request is added (Raven Peralta, Content Production & Traffic Coordinator). */
export const CREATIVE_REQUEST_NOTIFY_EMAILS = ["ravenperalta@mutant.ae"];

export const CREATIVE_SELECT = "*, company:companies(id, name, logo_url), project:projects(id, name)";

export const CREATIVE_STATUSES: { value: CreativeStatus; label: string; pill: string; card: string; dot: string; count: string; ring: string }[] = [
  { value: "production", label: "Production", pill: "bg-orange-50 text-orange-700 ring-orange-200", card: "border-orange-200 bg-orange-50", dot: "bg-orange-500", count: "bg-orange-100 text-orange-700", ring: "border-orange-300 ring-orange-300" },
  { value: "creative_development", label: "Creative Development", pill: "bg-blue-50 text-blue-700 ring-blue-200", card: "border-blue-200 bg-blue-50", dot: "bg-blue-500", count: "bg-blue-100 text-blue-700", ring: "border-blue-300 ring-blue-300" },
  { value: "creative_approval", label: "Creative Approval", pill: "bg-amber-50 text-amber-700 ring-amber-200", card: "border-amber-200 bg-amber-50", dot: "bg-amber-500", count: "bg-amber-100 text-amber-700", ring: "border-amber-300 ring-amber-300" },
  { value: "final_approval", label: "Final Approval", pill: "bg-violet-50 text-violet-700 ring-violet-200", card: "border-violet-200 bg-violet-50", dot: "bg-violet-500", count: "bg-violet-100 text-violet-700", ring: "border-violet-300 ring-violet-300" },
  { value: "completed", label: "Completed", pill: "bg-green-50 text-green-700 ring-green-200", card: "border-green-200 bg-green-50", dot: "bg-green-500", count: "bg-green-100 text-green-700", ring: "border-green-300 ring-green-300" },
];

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

export const CREATIVE_TYPES: { value: CreativeType; label: string; dot: string; projectType: string }[] = [
  { value: "branding", label: "Branding", dot: "bg-amber-500", projectType: "brand_development" },
  { value: "social_media", label: "Social Media", dot: "bg-pink-500", projectType: "social_media_seo" },
  { value: "performance_marketing", label: "Performance Marketing", dot: "bg-orange-500", projectType: "performance_marketing" },
];

/** Project types whose clients appear under Creatives. */
export const CREATIVE_PROJECT_TYPES = CREATIVE_TYPES.map((type) => type.projectType);

export function creativeStatusMeta(value: string | null | undefined) {
  return CREATIVE_STATUSES.find((status) => status.value === value) ?? CREATIVE_STATUSES[0];
}

export function creativeTypeMeta(value: string | null | undefined) {
  return CREATIVE_TYPES.find((type) => type.value === value) ?? CREATIVE_TYPES[0];
}

/** The creative types a project covers, from its project types. */
export function creativeTypesForProject(projectTypes: string[]) {
  return CREATIVE_TYPES.filter((type) => projectTypes.includes(type.projectType)).map((type) => type.value);
}

export const GUIDELINE_STRICTNESS: { value: "strict" | "some" | "free"; label: string }[] = [
  { value: "strict", label: "Follow strictly" },
  { value: "some", label: "Some flexibility" },
  { value: "free", label: "Free to explore" },
];

/** "CR-0012" */
export function creativeReference(request: Pick<CreativeRequest, "req_no">) {
  return `CR-${String(request.req_no).padStart(4, "0")}`;
}

export function isCreativeOverdue(request: Pick<CreativeRequest, "status" | "final_due">) {
  if (request.status === "completed") return false;
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return request.final_due < key;
}

export function formatCreativeDate(value: string | null | undefined) {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function normaliseCreative(row: Record<string, unknown>): CreativeRequest {
  const company = (Array.isArray(row.company) ? row.company[0] : row.company) as CreativeRequest["company"];
  const project = (Array.isArray(row.project) ? row.project[0] : row.project) as CreativeRequest["project"];
  return { ...(row as unknown as CreativeRequest), company: company ?? null, project: project ?? null };
}

/** Brief sections and fields, in the order of the Creative Request Brief sheet. */
export type BriefField = {
  key: keyof CreativeRequest;
  label: string;
  hint: string;
  kind?: "text" | "link";
};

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
      { key: "inspiration", label: "Peg / Inspiration", hint: "Paste reference links, if any.", kind: "link" },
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
      { key: "specs", label: "Specs / Platform", hint: "Size, format, number of pages/assets, platform or placement." },
      { key: "cta", label: "CTA", hint: "What action should the audience take, if applicable?" },
    ],
  },
];
