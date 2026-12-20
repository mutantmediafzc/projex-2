"use client";

import { useParams } from "next/navigation";
import ProjectTaskTable from "@/components/projects/ProjectTaskTable";

/** Production > Branding > one branding project: its full task list. */
export default function BrandingProjectTasksPage() {
  const { projectId } = useParams<{ projectId: string }>();
  return <ProjectTaskTable projectId={projectId} backHref="/brand-briefing-form" backLabel="Branding" />;
}
