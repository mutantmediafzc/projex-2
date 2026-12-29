import { NextResponse } from "next/server";
import { findPortal, portalOverview } from "@/lib/portal";

export const dynamic = "force-dynamic";

/** Public: everything in a client's portal (their calendars, ad projects, website projects and invoices). */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });
  return NextResponse.json(await portalOverview(company));
}
