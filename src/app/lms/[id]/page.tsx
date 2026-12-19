import DealsWorkspace from "../DealsWorkspace";

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DealsWorkspace dealId={id} />;
}
