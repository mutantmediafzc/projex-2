import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { creamUser } from "@/lib/social/auth";
import { metaConfigured, type PageOption } from "@/lib/social/meta";
import { linkedinConfigured, type OrgOption } from "@/lib/social/linkedin";
import { tiktokConfigured } from "@/lib/social/tiktok";
import { youtubeConfigured } from "@/lib/social/youtube";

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
  const { data: others } = await supabaseAdmin
    .from("social_connections")
    .select("provider, account_id, account_label, account_name, options, connected_at, last_error")
    .eq("project_id", id)
    .in("provider", ["linkedin", "tiktok", "youtube"]);
  const li = (others ?? []).find((c) => c.provider === "linkedin");
  const tt = (others ?? []).find((c) => c.provider === "tiktok");
  const yt = (others ?? []).find((c) => c.provider === "youtube");
  return NextResponse.json({
    linkedin: {
      configured: linkedinConfigured(),
      connection: li
        ? { orgId: li.account_id, orgName: li.account_label, orgs: (li.options as OrgOption[] | null) ?? [], connectedAt: li.connected_at, lastError: li.last_error }
        : null,
    },
    tiktok: {
      configured: tiktokConfigured(),
      connection: tt ? { username: tt.account_label, displayName: tt.account_name, connectedAt: tt.connected_at, lastError: tt.last_error } : null,
    },
    youtube: {
      configured: youtubeConfigured(),
      connection: yt ? { handle: yt.account_label, channelName: yt.account_name, channelId: yt.account_id, connectedAt: yt.connected_at, lastError: yt.last_error } : null,
    },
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
  const { pageId, provider, orgId } = (await request.json().catch(() => ({}))) as { pageId?: string; provider?: string; orgId?: string };
  if (provider === "linkedin") {
    const { data: li } = await supabaseAdmin.from("social_connections").select("options").eq("project_id", id).eq("provider", "linkedin").maybeSingle();
    const org = ((li?.options as OrgOption[] | null) ?? []).find((o) => o.id === orgId);
    if (!org) return NextResponse.json({ error: "Pick one of the LinkedIn Pages this login administers." }, { status: 400 });
    const { error } = await supabaseAdmin
      .from("social_connections")
      .update({ account_id: org.id, account_label: org.name, last_error: null, updated_at: new Date().toISOString() })
      .eq("project_id", id)
      .eq("provider", "linkedin");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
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

/** DELETE ?provider=meta|linkedin|tiktok|youtube: disconnects that account for this client (Facebook and Instagram by default). */
export async function DELETE(request: NextRequest, { params }: Params) {
  if (!(await creamUser(request))) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const { id } = await params;
  const provider = request.nextUrl.searchParams.get("provider") ?? "meta";
  if (!["meta", "linkedin", "tiktok", "youtube"].includes(provider)) return NextResponse.json({ error: "Unknown account." }, { status: 400 });
  const { error } = await supabaseAdmin.from("social_connections").delete().eq("project_id", id).eq("provider", provider);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
