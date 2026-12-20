import { redirect } from "next/navigation";

/** Performance Marketing is now one campaign list; a project's campaigns are that list filtered to the project. */
export default async function ProjectPerformanceMarketing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/performance-marketing?project=${id}`);
}
