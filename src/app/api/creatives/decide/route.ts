import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { onlyActive } from "@/lib/notificationSettingsServer";
import { approversFor, defaultCreatives, isSuperAdmin, loadRequest, requestTable, trafficFor } from "@/lib/creativeApprovals";

async function caller(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data } = await supabaseAdmin.auth.getUser(token);
  return data?.user ?? null;
}

const kindOf = (value: unknown) => (["ad", "branding"] as const).find((k) => k === value) ?? null;

/** May this person approve or reject it: one of its approvers, or an Owner or Super Admin. */
async function mayDecide(userId: string, approvers: string[]) {
  if (approvers.includes(userId)) return true;
  return isSuperAdmin(userId);
}

/** GET ?kind=&id=: whether the signed-in person can approve it, who approves it, and who is assigned by default. */
export async function GET(request: NextRequest) {
  const user = await caller(request);
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const kind = kindOf(request.nextUrl.searchParams.get("kind"));
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!kind || !id) return NextResponse.json({ error: "Missing request." }, { status: 400 });
  const found = await loadRequest(kind, id);
  if (!found) return NextResponse.json({ error: "Request not found." }, { status: 404 });
  const [approvers, creatives] = await Promise.all([approversFor(found.row.project_id, found.type), defaultCreatives(found.row.project_id)]);
  // "View as": an Owner previewing someone sees the request as that person would (whether they can approve it).
  const asId = request.nextUrl.searchParams.get("as");
  const previewing = asId && asId !== user.id && (await isSuperAdmin(user.id)) ? asId : null;
  const { data: names } = approvers.length ? await supabaseAdmin.from("users").select("id, full_name").in("id", approvers) : { data: [] };
  return NextResponse.json({
    canDecide: previewing ? approvers.includes(previewing) || (await isSuperAdmin(previewing)) : await mayDecide(user.id, approvers),
    isApprover: approvers.includes(previewing ?? user.id),
    approvers: (names ?? []).map((u) => (u.full_name as string | null) ?? "Someone"),
    role: found.type === "performance_marketing" ? "Content Creation" : "Creative Team Lead",
    defaultAssigned: creatives,
  });
}

/** POST { kind, id, action: "approve" | "reject", assigned?: string[] }: approve (with who creates it) or reject an Open request. */
export async function POST(request: NextRequest) {
  const user = await caller(request);
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const kind = kindOf(body.kind);
  const id = typeof body.id === "string" ? body.id : "";
  const action = body.action === "approve" || body.action === "reject" ? body.action : null;
  if (!kind || !id || !action) return NextResponse.json({ error: "Missing request." }, { status: 400 });

  const found = await loadRequest(kind, id);
  if (!found) return NextResponse.json({ error: "Request not found." }, { status: 404 });
  const { row, type, client, noun } = found;
  if (row.status !== "open") return NextResponse.json({ error: "This request has already been decided." }, { status: 409 });
  const approvers = await approversFor(row.project_id, type);
  if (!(await mayDecide(user.id, approvers))) {
    return NextResponse.json({ error: `Only the project's ${type === "performance_marketing" ? "Content Creation" : "Creative Team Lead"} people can approve or reject this request.` }, { status: 403 });
  }

  const assigned = action === "approve" ? await onlyActive(Array.isArray(body.assigned) ? (body.assigned as unknown[]).filter((v): v is string => typeof v === "string") : []) : [];
  if (action === "approve" && !assigned.length) return NextResponse.json({ error: "Choose who will create it." }, { status: 400 });

  const now = new Date().toISOString();
  const { data: updated, error } = await supabaseAdmin
    .from(requestTable(kind))
    .update({ status: action === "approve" ? "approved" : "rejected", ...(action === "approve" ? { stage: "production" } : {}), assigned_ids: assigned, decided_by: user.id, decided_at: now, updated_at: now })
    .eq("id", id)
    .eq("status", "open")
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated?.length) return NextResponse.json({ error: "This request has already been decided." }, { status: 409 });

  const [{ data: me }, traffic] = await Promise.all([supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle(), trafficFor(row.project_id)]);
  const by = (me?.full_name as string | null) ?? null;
  const link = `/creatives?tab=requests&request=${kind}:${id}`;
  const verb = action === "approve" ? "approved" : "rejected";
  const { data: assignedNames } = assigned.length ? await supabaseAdmin.from("users").select("full_name").in("id", assigned) : { data: [] };
  await supabaseAdmin.from("creative_request_history").insert({
    kind,
    request_id: id,
    actor_id: user.id,
    actor_name: by,
    event: verb,
    detail: action === "approve" ? `Assigned to ${(assignedNames ?? []).map((u) => u.full_name).filter(Boolean).join(", ")}` : null,
  });

  // The requestor and Traffic.
  await notifyUsers(
    [row.created_by, ...traffic],
    {
      name: `${noun} request for ${client} has been ${verb}`,
      content: `"${row.title}" was ${verb}${by ? ` by ${by}` : ""}.${action === "approve" ? " It has been added to the client's creative calendar." : ""}`,
      source: "creative",
      link,
      createdByName: by,
      priority: action === "approve" ? "medium" : "high",
    },
    { exclude: user.id },
  );
  // The people who will create it.
  if (action === "approve") {
    await notifyUsers(
      assigned,
      {
        name: `New ${noun.toLowerCase()} for ${client}`,
        content: `You've been assigned "${row.title}" for ${client}.`,
        source: "creative",
        link,
        createdByName: by,
        priority: "medium",
      },
      { exclude: user.id },
    );
  }
  return NextResponse.json({ ok: true });
}
