import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** Public: a project's timeline for the client. Only task names, dates and status; notes and assignees stay internal. */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!token || token.length < 20) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });

  const { data: link } = await supabaseAdmin.from("project_share_links").select("id, project_id, expires_at").eq("token", token).maybeSingle();
  if (!link) return NextResponse.json({ error: "This link isn't valid. Ask your account manager for a new one." }, { status: 404 });
  if (link.expires_at && new Date(link.expires_at) < new Date()) {
    return NextResponse.json({ error: "This link has been turned off. Ask your account manager for a new one." }, { status: 410 });
  }

  const [{ data: project }, { data: tasks }] = await Promise.all([
    supabaseAdmin.from("projects").select("name, status, company:companies(name, logo_url)").eq("id", link.project_id).maybeSingle(),
    supabaseAdmin
      .from("tasks")
      .select("id, name, status, activity_date, completed_at, created_at")
      .eq("project_id", link.project_id)
      .in("source", ["operations", "admin"])
      .limit(1000),
  ]);
  if (!project) return NextResponse.json({ error: "This project is no longer available." }, { status: 404 });

  const company = Array.isArray(project.company) ? project.company[0] : project.company;
  const steps = (tasks ?? [])
    .map((task) => ({
      id: task.id as string,
      name: task.name as string,
      status: task.status === "completed" ? "done" : task.status === "in_progress" ? "in_progress" : "planned",
      date: (task.activity_date as string | null) ?? (task.created_at as string),
      completedAt: (task.completed_at as string | null) ?? null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return NextResponse.json({
    project: { name: project.name, status: project.status, companyName: company?.name ?? null, logoUrl: company?.logo_url ?? null },
    steps,
  });
}
