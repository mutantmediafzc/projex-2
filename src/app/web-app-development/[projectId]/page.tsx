"use client";

import { useParams } from "next/navigation";
import ProjectTaskTable from "@/components/projects/ProjectTaskTable";

/** Production > Web & App Development > one project: its full task list. */
export default function WebAppProjectTasksPage() {
  const { projectId } = useParams<{ projectId: string }>();
  return <ProjectTaskTable projectId={projectId} backHref="/web-app-development" backLabel="Web & App Development" withTeamAndShare editableTitle />;
}
