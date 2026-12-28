import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerWithRole } from "@/lib/userRoleAccess";
import { importFromSite } from "@/lib/sitePublish";

/**
 * The client's website connection (SEO & GEO > Settings, Admins).
 *   PUT  { site_url, enabled }  save it
 *   POST { action: "import" }   pull every post already on the site into Cream
 */
async function admin(request: NextRequest) {
  const caller = await callerWithRole(request);
  if (!caller) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (caller.role === "staff") return NextResponse.json({ error: "Only Admins can manage the website connection." }, { status: 403 });
  return null;
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = await admin(request);
  if (denied) return denied;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { site_url?: unknown; enabled?: unknown };
  let siteUrl = "";
  try {
    const parsed = new URL(String(body.site_url ?? "").trim());
    if (parsed.protocol !== "https:") throw new Error();
    siteUrl = parsed.origin;
  } catch {
    return NextResponse.json({ error: "Enter the website address, starting with https://" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("seo_site_connections")
    .upsert({ project_id: id, site_url: siteUrl, enabled: body.enabled !== false, updated_at: new Date().toISOString() })
    .select("project_id, site_url, enabled, categories, authors, last_import_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ connection: data });
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = await admin(request);
  if (denied) return denied;
  const { id } = await context.params;
  try {
    return NextResponse.json(await importFromSite(id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Import failed." }, { status: 502 });
  }
}
