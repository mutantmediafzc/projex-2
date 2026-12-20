import { redirect } from "next/navigation";

/** A project's Performance Marketing (campaigns and their creative assets). */
export default async function ProjectPerformanceMarketing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/performance-marketing/${id}`);
}
