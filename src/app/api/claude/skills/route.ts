import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolveAccess } from "@/lib/claudeTools";
import { COMMAND_PATTERN } from "@/lib/claudeSkills";

/** Claude skills: everyone signed in can list the enabled ones; Super Admins add, edit and delete. */

async function signedIn(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return null;
  return resolveAccess(data.user);
}

export async function GET(request: NextRequest) {
  const access = await signedIn(request);
  if (!access) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  let query = supabaseAdmin.from("claude_skills").select("id, command, name, description, instructions, enabled, updated_at").order("command");
  if (!access.isSuperAdmin) query = query.eq("enabled", true);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const skills = (data ?? []).map((skill) => (access.isSuperAdmin ? skill : { ...skill, instructions: undefined }));
  return NextResponse.json({ skills, canManage: access.isSuperAdmin });
}

type SkillBody = { id?: string; command?: string; name?: string; description?: string; instructions?: string; enabled?: boolean };

function clean(body: SkillBody) {
  const command = (body.command ?? "").trim().replace(/^\//, "").toLowerCase();
  const name = (body.name ?? "").trim();
  const instructions = (body.instructions ?? "").trim();
  if (!COMMAND_PATTERN.test(command)) return { error: "The command can use lowercase letters, numbers and hyphens only, for example operation-rank." };
  if (!name) return { error: "Give the skill a name." };
  if (!instructions) return { error: "Add the skill's instructions." };
  return { value: { command, name, description: (body.description ?? "").trim(), instructions, enabled: body.enabled !== false } };
}

export async function POST(request: NextRequest) {
  const access = await signedIn(request);
  if (!access?.isSuperAdmin) return NextResponse.json({ error: "Only Super Admins can manage skills." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as SkillBody;
  const result = clean(body);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 422 });
  const row = { ...result.value, updated_at: new Date().toISOString() };
  const { data, error } = body.id
    ? await supabaseAdmin.from("claude_skills").update(row).eq("id", body.id).select().single()
    : await supabaseAdmin.from("claude_skills").insert({ ...row, created_by: access.userId }).select().single();
  if (error) {
    const message = error.code === "23505" ? `/${result.value.command} is already used by another skill.` : error.message;
    return NextResponse.json({ error: message }, { status: 422 });
  }
  return NextResponse.json({ skill: data });
}

export async function DELETE(request: NextRequest) {
  const access = await signedIn(request);
  if (!access?.isSuperAdmin) return NextResponse.json({ error: "Only Super Admins can manage skills." }, { status: 403 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Which skill?" }, { status: 400 });
  const { error } = await supabaseAdmin.from("claude_skills").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
