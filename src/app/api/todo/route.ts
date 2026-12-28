import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * To Do feed: every task a person has to act on, from deals (lead tasks) and
 * from projects (production tasks), plus their own standalone tasks.
 * Notification rows that also live in the tasks table (social media workflow,
 * leave and document request alerts) are left out; they belong to Notifications.
 *
 * Deal names come from campaign_form_submissions, which has RLS with no client
 * policies, so this route reads with the service role and enforces access itself:
 * staff only ever get their own tasks; admins can look at anyone's.
 */

const TASK_SOURCES = ["operations", "admin"];

async function authenticate(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : data.user;
}

async function isAdminUser(userId: string, metadata: Record<string, unknown>) {
  const metaRole = typeof metadata.role === "string" ? metadata.role.toLowerCase() : "";
  if (metaRole === "admin" || metaRole === "super_admin" || metaRole === "owner" || metaRole === "hr" || metaRole === "expense") return true;
  const { data } = await supabaseAdmin.from("users").select("role").eq("id", userId).maybeSingle();
  const dbRole = typeof data?.role === "string" ? data.role.toLowerCase() : "";
  return dbRole === "admin" || dbRole === "super_admin" || dbRole === "owner" || dbRole === "hr" || dbRole === "expense";
}

type DealRow = { id: string; lead_name: string | null; email: string | null; questionnaire: unknown } | null;

function dealName(deal: DealRow) {
  if (!deal) return null;
  if (deal.lead_name) return deal.lead_name;
  if (Array.isArray(deal.questionnaire)) {
    // Same lookup the Deals page uses (DealsWorkspace getContact).
    const entries = deal.questionnaire as { id?: string; question?: unknown; answer?: unknown }[];
    const answer = (ids: string[], match: string) => {
      const item = entries.find(
        (entry) => ids.includes(String(entry.id ?? "")) || String(entry.question ?? "").toLowerCase().includes(match),
      );
      if (Array.isArray(item?.answer)) return item.answer.join(", ").trim();
      return item?.answer == null ? "" : String(item.answer).trim();
    };
    const name =
      answer(["fullName"], "full name") ||
      [answer(["firstName"], "first name"), answer(["lastName"], "last name")].filter(Boolean).join(" ");
    if (name) return name;
  }
  return deal.email || "Untitled deal";
}

export async function GET(request: NextRequest) {
  const user = await authenticate(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = await isAdminUser(user.id, (user.user_metadata || {}) as Record<string, unknown>);
  const requested = request.nextUrl.searchParams.get("assignee") || "me";
  const assignee = admin ? requested : "me";

  let query = supabaseAdmin
    .from("tasks")
    .select(
      "id, name, content, status, priority, type, activity_date, created_at, completed_at, source, project_id, lead_submission_id, assigned_user_id, assigned_user_name, created_by_name, project:projects(id, name), deal:campaign_form_submissions(id, lead_name, email, questionnaire)",
    )
    .or(`source.is.null,source.in.(${TASK_SOURCES.join(",")})`)
    .order("activity_date", { ascending: true, nullsFirst: false })
    .limit(5000);

  if (assignee === "me") query = query.eq("assigned_user_id", user.id);
  else if (assignee === "unassigned") query = query.is("assigned_user_id", null);
  else if (assignee !== "all") query = query.eq("assigned_user_id", assignee);

  const [tasksResult, usersResult] = await Promise.all([
    query,
    admin
      ? supabaseAdmin
          .from("users")
          .select("id, full_name, email")
          .or("is_active.is.null,is_active.eq.true")
          .order("full_name", { ascending: true })
      : supabaseAdmin.from("users").select("id, full_name, email").eq("id", user.id),
  ]);

  if (tasksResult.error) {
    return NextResponse.json({ error: tasksResult.error.message }, { status: 500 });
  }

  const tasks = (tasksResult.data ?? []).map((row) => {
    const project = (Array.isArray(row.project) ? row.project[0] : row.project) as { id: string; name: string } | null;
    const deal = (Array.isArray(row.deal) ? row.deal[0] : row.deal) as DealRow;
    return {
      id: row.id,
      name: row.name,
      content: row.content,
      status: row.status,
      priority: row.priority,
      type: row.type,
      activity_date: row.activity_date,
      created_at: row.created_at,
      completed_at: row.completed_at,
      source: row.source,
      assigned_user_id: row.assigned_user_id,
      assigned_user_name: row.assigned_user_name,
      created_by_name: row.created_by_name,
      project_id: row.project_id,
      lead_submission_id: row.lead_submission_id,
      project: project ? { id: project.id, name: project.name } : null,
      deal: deal ? { id: deal.id, name: dealName(deal) } : null,
    };
  });

  return NextResponse.json({
    isAdmin: admin,
    userId: user.id,
    tasks,
    users: (usersResult.data ?? []).map((row) => ({ id: row.id, name: row.full_name || row.email || "Unknown" })),
  });
}
