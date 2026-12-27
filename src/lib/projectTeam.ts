/**
 * Project teams (Production > Team Management), stored in projects.team as { role_key: [user ids] }.
 * A project only shows the roles that belong to its project types: a Social Media project has no SEO & GEO role.
 * Saving copies the team onto the project's linked Social Media / SEO & GEO / Email client (social_projects),
 * which is what workflow notifications and calendar access read.
 */

export type TeamRoleKey =
  | "project_manager_ids"
  | "account_manager_ids"
  | "content_approver_ids"
  | "client_approver_ids"
  | "creative_team_lead_ids"
  | "creative_ids"
  | "content_creator_ids"
  | "production_traffic_coordinator_ids"
  | "videographer_ids"
  | "social_media_specialist_ids"
  | "performance_marketer_ids"
  | "website_blogs_specialist_ids"
  | "seo_content_writer_ids"
  | "email_whatsapp_specialist_ids"
  | "email_content_writer_ids"
  | "email_creative_ids"
  | "ui_ux_designer_ids"
  | "frontend_developer_ids"
  | "backend_developer_ids";

export type ProjectTeam = Partial<Record<TeamRoleKey, string[]>>;

export const TEAM_ROLES: Record<TeamRoleKey, { label: string; description: string }> = {
  project_manager_ids: { label: "Project Management", description: "Oversees project execution" },
  account_manager_ids: { label: "Account Management", description: "Manages the client relationship" },
  content_approver_ids: { label: "Content Approval", description: "Approves content before it goes to the client" },
  client_approver_ids: { label: "Client Approval", description: "A Super Admin who approves social posts, articles and press releases on the client's behalf. Empty: only the client approves" },
  creative_team_lead_ids: { label: "Creative Team Lead", description: "Leads creative direction" },
  creative_ids: { label: "Creative", description: "Creates visual and video assets" },
  content_creator_ids: { label: "Content Creation", description: "Creates content for all platforms" },
  production_traffic_coordinator_ids: { label: "Production & Traffic Coordination", description: "Coordinates production schedules and workflow traffic" },
  videographer_ids: { label: "Photography/Videography", description: "Handles photo and video shoots" },
  social_media_specialist_ids: { label: "Social Media", description: "Handles captions and publishing" },
  performance_marketer_ids: { label: "Performance Marketing", description: "Runs the ads and boosted content" },
  website_blogs_specialist_ids: { label: "Technical SEO & GEO", description: "Owns keywords, technical and on-page SEO, and GEO" },
  seo_content_writer_ids: { label: "SEO Content Writing", description: "Writes the articles and press releases" },
  email_whatsapp_specialist_ids: { label: "Email & WhatsApp Marketing", description: "Builds, schedules and sends the campaigns" },
  email_content_writer_ids: { label: "Email Content Writing", description: "Writes the email and WhatsApp copy" },
  email_creative_ids: { label: "Email Creative", description: "Designs the campaign visuals" },
  ui_ux_designer_ids: { label: "UI/UX Design", description: "Designs the screens, flows and prototypes" },
  frontend_developer_ids: { label: "Front End Development", description: "Builds the pages and app screens" },
  backend_developer_ids: { label: "Back End Development", description: "Builds the database, CMS, APIs and integrations" },
};

const COMMON: TeamRoleKey[] = ["project_manager_ids", "account_manager_ids", "content_approver_ids"];

/** Roles each project type brings, grouped. Types not listed only have the client and project roles. */
const TYPE_GROUPS: Record<string, { title: string; keys: TeamRoleKey[] }[]> = {
  social_media_seo: [
    { title: "Creative and production", keys: ["creative_team_lead_ids", "creative_ids", "content_creator_ids", "production_traffic_coordinator_ids", "videographer_ids"] },
    { title: "Social Media", keys: ["social_media_specialist_ids"] },
  ],
  performance_marketing: [
    { title: "Creative and production", keys: ["creative_team_lead_ids", "creative_ids", "content_creator_ids", "production_traffic_coordinator_ids"] },
    { title: "Performance Marketing", keys: ["performance_marketer_ids"] },
  ],
  seo_aeo: [{ title: "SEO & GEO", keys: ["website_blogs_specialist_ids", "seo_content_writer_ids"] }],
  email_whatsapp: [{ title: "Email & WhatsApp", keys: ["email_whatsapp_specialist_ids", "email_content_writer_ids", "email_creative_ids"] }],
  brand_development: [{ title: "Creative and production", keys: ["creative_team_lead_ids", "creative_ids"] }],
  content_creation: [
    { title: "Creative and production", keys: ["creative_team_lead_ids", "creative_ids", "content_creator_ids", "production_traffic_coordinator_ids", "videographer_ids"] },
  ],
  digital_marketing: [{ title: "Channels", keys: ["social_media_specialist_ids", "performance_marketer_ids"] }],
  event_services: [{ title: "Creative and production", keys: ["content_creator_ids", "production_traffic_coordinator_ids", "videographer_ids"] }],
  web_design: [{ title: "Design and development", keys: ["ui_ux_designer_ids", "frontend_developer_ids", "backend_developer_ids"] }],
  app_design: [{ title: "Design and development", keys: ["ui_ux_designer_ids", "frontend_developer_ids", "backend_developer_ids"] }],
  studio_rental: [{ title: "Creative and production", keys: ["production_traffic_coordinator_ids", "videographer_ids"] }],
};

/** The role groups shown for a project, merging its types and never repeating a role. */
/** Project types whose content the client approves (social posts, SEO & GEO articles and press releases). */
const CLIENT_APPROVAL_TYPES = ["social_media_seo", "seo_aeo", "digital_marketing", "content_creation"];

export function teamGroupsFor(projectTypes: string[]) {
  const common: TeamRoleKey[] = projectTypes.some((t) => CLIENT_APPROVAL_TYPES.includes(t)) ? [...COMMON, "client_approver_ids"] : [...COMMON];
  const groups: { title: string; keys: TeamRoleKey[] }[] = [{ title: "Client and project", keys: common }];
  const seen = new Set<TeamRoleKey>(common);
  projectTypes.forEach((type) =>
    (TYPE_GROUPS[type] ?? []).forEach((group) => {
      const keys = group.keys.filter((key) => !seen.has(key));
      if (!keys.length) return;
      keys.forEach((key) => seen.add(key));
      const existing = groups.find((item) => item.title === group.title);
      if (existing) existing.keys.push(...keys);
      else groups.push({ title: group.title, keys });
    }),
  );
  return groups;
}

/** How a project's team maps onto each linked client (client column <- project role). */
export const CLIENT_TEAM_MAP: Record<"social" | "seo" | "email", Partial<Record<string, TeamRoleKey>>> = {
  social: {
    project_manager_ids: "project_manager_ids",
    account_manager_ids: "account_manager_ids",
    content_approver_ids: "content_approver_ids",
    client_approver_ids: "client_approver_ids",
    creative_team_lead_ids: "creative_team_lead_ids",
    creative_ids: "creative_ids",
    content_creator_ids: "content_creator_ids",
    production_traffic_coordinator_ids: "production_traffic_coordinator_ids",
    videographer_ids: "videographer_ids",
    social_media_specialist_ids: "social_media_specialist_ids",
    performance_marketer_ids: "performance_marketer_ids",
  },
  seo: {
    project_manager_ids: "project_manager_ids",
    account_manager_ids: "account_manager_ids",
    content_approver_ids: "content_approver_ids",
    client_approver_ids: "client_approver_ids",
    website_blogs_specialist_ids: "website_blogs_specialist_ids",
    content_creator_ids: "seo_content_writer_ids",
  },
  email: {
    project_manager_ids: "project_manager_ids",
    account_manager_ids: "account_manager_ids",
    content_approver_ids: "content_approver_ids",
    email_whatsapp_specialist_ids: "email_whatsapp_specialist_ids",
    content_creator_ids: "email_content_writer_ids",
    creative_ids: "email_creative_ids",
  },
};

/** The client columns to update for one changed project role. */
export function clientUpdatesFor(service: "social" | "seo" | "email", role: TeamRoleKey, ids: string[]) {
  const updates: Record<string, string[] | null> = {};
  Object.entries(CLIENT_TEAM_MAP[service]).forEach(([column, projectRole]) => {
    if (projectRole === role) updates[column] = ids.length ? ids : null;
  });
  return updates;
}
