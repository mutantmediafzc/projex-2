import { redirect } from "next/navigation";

/** Performance Marketing work (ad creatives) is on the project page itself, under Requests. */
export default async function ProjectPerformanceMarketing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/projects/${id}`);
}
