import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { SERVICE_LABEL, SERVICE_PATH, clientTeam, notifyUsers } from "@/lib/notify";

/** Signed-in: an SEO & GEO article or an Email & WhatsApp campaign moved status. Content Approval notifies the client's content approvers. */
export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const kind = body.kind === "email" ? "email" : body.kind === "seo" ? "seo" : null;
  const itemId = typeof body.itemId === "string" ? body.itemId : "";
  if (!kind || !itemId) return NextResponse.json({ error: "Missing item." }, { status: 400 });

  const { data: item } = await supabaseAdmin
    .from(kind === "seo" ? "website_blogs" : "email_campaigns")
    .select("id, title, status, project_id")
    .eq("id", itemId)
    .maybeSingle();
  if (!item?.project_id) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (item.status !== "content_approval" && !(kind === "seo" && item.status === "client_approval")) return NextResponse.json({ sent: 0 });

  const team = await clientTeam(item.project_id as string);
  if (!team) return NextResponse.json({ sent: 0 });

  const { data: me } = await supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle();
  const actor = (me?.full_name as string | null) || user.email || "A teammate";
  const noun = kind === "seo" ? "article" : "campaign";

  // Client Approval: the Super Admin assigned to approve on the client's behalf.
  if (item.status === "client_approval") {
    const sent = await notifyUsers(
      team.clientApprovers,
      {
        name: `${SERVICE_LABEL[kind]}: Client Approval`,
        content: `${actor} sent the ${noun} "${item.title || "Untitled"}" for ${team.name} to Client Approval. You can approve it on the client's behalf.`,
        source: "seo_workflow",
        link: `${SERVICE_PATH[kind]}/${team.id}?open=${item.id}`,
        createdByName: actor,
      },
      { exclude: user.id },
    );
    return NextResponse.json({ sent });
  }
  const sent = await notifyUsers(
    team.approvers,
    {
      name: `${SERVICE_LABEL[kind]}: Content Approval`,
      content: `${actor} sent the ${noun} "${item.title || "Untitled"}" for ${team.name} to Content Approval.`,
      source: kind === "seo" ? "seo_workflow" : "email_workflow",
      link: `${SERVICE_PATH[kind]}/${team.id}?open=${item.id}`,
      createdByName: actor,
    },
    { exclude: user.id },
  );
  return NextResponse.json({ sent });
}
