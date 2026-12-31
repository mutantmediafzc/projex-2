"use client";

import TaskProjectsList from "@/components/projects/TaskProjectsList";

const WEB_APP_TYPES = ["web_design", "app_design"];
const TEAM_ROLES = [
  { key: "ui_ux_designer_ids", label: "UI/UX Design" },
  { key: "frontend_developer_ids", label: "Front End Development" },
  { key: "backend_developer_ids", label: "Back End Development" },
];

/** Production > Web & App Development: every Web Design and App Design project; a row opens its task list. */
export default function WebAppDevelopmentPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Web &amp; App Development</h1>
        <p className="mt-1 text-sm text-slate-500">Web Design and App Design projects. Open one to see and manage its tasks.</p>
      </div>
      <TaskProjectsList types={WEB_APP_TYPES} hrefFor={(id) => `/web-app-development/${id}`} calendarTitle teamRoles={TEAM_ROLES} />
    </div>
  );
}
