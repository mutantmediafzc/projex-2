import { notFound } from "next/navigation";
import { loadSharedInvoice } from "@/app/public/invoice/[token]/load";
import InvoiceView from "./InvoiceView";

export const dynamic = "force-dynamic";

/** One invoice or quote inside the portal, in the portal's design; Download PDF gives the usual invoice document. */
export default async function PortalInvoice({ params }: { params: Promise<{ token: string; invoice: string }> }) {
  const { token, invoice } = await params;
  const found = await loadSharedInvoice(invoice);
  if (!found) notFound();
  return <InvoiceView portalToken={token} invoice={found.invoice} settings={found.settings} paid={found.paid} />;
}
