/** Project types. A project can have several (projects.project_types); projects.project_type is the first. */
export const PROJECT_TYPES: { value: string; label: string; dot: string; hasCalendar?: boolean; hasSeoClient?: boolean; hasEmailClient?: boolean }[] = [
  { value: "social_media_seo", label: "Social Media Marketing", dot: "bg-pink-500", hasCalendar: true },
  { value: "performance_marketing", label: "Performance Marketing", dot: "bg-orange-500" },
  { value: "seo_aeo", label: "SEO & GEO", dot: "bg-green-600", hasSeoClient: true },
  { value: "email_whatsapp", label: "Email & WhatsApp Marketing", dot: "bg-emerald-500", hasEmailClient: true },
  { value: "app_design", label: "App Design & Development", dot: "bg-fuchsia-500" },
  { value: "brand_development", label: "Brand Development", dot: "bg-amber-500" },
  { value: "content_creation", label: "Content Creation", dot: "bg-rose-400" },
  { value: "digital_marketing", label: "Digital Marketing", dot: "bg-cyan-500" },
  { value: "event_services", label: "Event Services", dot: "bg-teal-500" },
  { value: "studio_rental", label: "Studio Rental / Production / Editing", dot: "bg-lime-600" },
  { value: "technical_assistance", label: "Technical Assistance & Configuration", dot: "bg-stone-500" },
  { value: "web_design", label: "Web Design & Development", dot: "bg-blue-500" },
];

export function projectTypeMeta(value: string | null | undefined) {
  return value ? PROJECT_TYPES.find((type) => type.value === value) ?? null : null;
}

/** The types a project covers, from project_types, falling back to the single project_type. */
export function projectTypeList(project: { project_types?: string[] | null; project_type?: string | null }) {
  if (project.project_types && project.project_types.length) return project.project_types;
  return project.project_type ? [project.project_type] : [];
}
