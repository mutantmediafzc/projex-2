import SharedTimelinePage from "@/app/timeline/[token]/page";

/** A website project's timeline inside the portal (the same view as its timeline link). */
export default async function PortalTimeline({ params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  return <SharedTimelinePage params={Promise.resolve({ token: link })} />;
}
