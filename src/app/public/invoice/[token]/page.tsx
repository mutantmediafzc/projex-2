import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadSharedInvoice } from "./load";
import PublicInvoice from "./PublicInvoice";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mutant Media",
  robots: { index: false, follow: false },
};

/** Client-facing quote or invoice, opened from the link shared from Quotations / Invoices. */
export default async function PublicInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await loadSharedInvoice(token);
  if (!found) notFound();
  return <PublicInvoice invoice={found.invoice} settings={found.settings} paid={found.paid} />;
}
