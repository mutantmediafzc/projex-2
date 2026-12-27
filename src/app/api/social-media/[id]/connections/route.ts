import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { metaConfigured, type PageOption } from "@/lib/social/meta";

type Params = { params: Promise<{ id: string }> };

/** GET: this client's Facebook and Instagram connection, without any tokens. */
export async function GET(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { data } = await supabaseAdmin
    .from("social_connections")
    .select("account_name, options, facebook_page_id, facebook_page_name, instagram_id, instagram_username, connected_at, token_expires_at, last_error")
    .eq("project_id", id)
    .eq("provider", "meta")
    .maybeSingle();
  const pages = ((data?.options as PageOption[] | null) ?? []).map((p) => ({ id: p.id, name: p.name, instagram: p.instagram }));
  return NextResponse.json({
    configured: metaConfigured(),
    meta: data
      ? {
          accountName: data.account_name,
          connectedAt: data.connected_at,
          pageId: data.facebook_page_id,
          pageName: data.facebook_page_name,
          instagramId: data.instagram_id,
          instagramUsername: data.instagram_username,
          lastError: data.last_error,
          pages,
        }
      : null,
  });
}

/** PATCH { pageId }: picks which Facebook Page (and its linked Instagram) this client publishes to. */
export async function PATCH(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { pageId } = (await request.json().catch(() => ({}))) as { pageId?: string };
  const { data } = await supabaseAdmin.from("social_connections").select("options").eq("project_id", id).eq("provider", "meta").maybeSingle();
  const page = ((data?.options as PageOption[] | null) ?? []).find((p) => p.id === pageId);
  if (!page) return NextResponse.json({ error: "Pick one of the Pages this login manages." }, { status: 400 });
  const { error } = await supabaseAdmin
    .from("social_connections")
    .update({
      facebook_page_id: page.id,
      facebook_page_name: page.name,
      page_token: page.token,
      instagram_id: page.instagram?.id ?? null,
      instagram_username: page.instagram?.username ?? null,
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("project_id", id)
    .eq("provider", "meta");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** DELETE: disconnects Facebook and Instagram for this client. */
export async function DELETE(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const { error } = await supabaseAdmin.from("social_connections").delete().eq("project_id", id).eq("provider", "meta");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
