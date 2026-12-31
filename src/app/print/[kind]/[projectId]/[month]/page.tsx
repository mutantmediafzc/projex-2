import PrintDocument from "./PrintDocument";

export default async function PrintPage({ params }: { params: Promise<{ kind: string; projectId: string; month: string }> }) {
  const { kind, projectId, month } = await params;
  return <PrintDocument kind={kind} projectId={projectId} month={month} />;
}
