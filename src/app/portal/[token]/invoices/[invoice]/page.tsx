import PublicInvoicePage from "@/app/public/invoice/[token]/page";

export const dynamic = "force-dynamic";

/** One invoice or quote inside the portal (the same page as its own link, with Print / Save as PDF). */
export default async function PortalInvoice({ params }: { params: Promise<{ invoice: string }> }) {
  const { invoice } = await params;
  return <PublicInvoicePage params={Promise.resolve({ token: invoice })} />;
}
