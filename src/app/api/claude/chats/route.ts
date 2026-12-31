import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** Saved Claude chats. Everyone signed in sees, saves, renames and deletes only their own. */

type Turn = { role: "user" | "assistant"; content: string; steps?: string[] };

async function userId(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

const unauthorised = () => NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });

function cleanTitle(value: unknown) {
  const title = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return title.length > 80 ? `${title.slice(0, 79)}…` : title;
}

function cleanTurns(value: unknown): Turn[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((turn) => turn && (turn.role === "user" || turn.role === "assistant") && typeof turn.content === "string")
    .map((turn) => ({
      role: turn.role,
      content: turn.content as string,
      ...(Array.isArray(turn.steps) ? { steps: (turn.steps as unknown[]).filter((step): step is string => typeof step === "string") } : {}),
    }));
}

export async function GET(request: NextRequest) {
  const uid = await userId(request);
  if (!uid) return unauthorised();
  const id = request.nextUrl.searchParams.get("id");
  if (id) {
    const { data, error } = await supabaseAdmin.from("claude_chats").select("id, title, turns, updated_at").eq("id", id).eq("user_id", uid).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    return NextResponse.json({ chat: data });
  }
  const { data, error } = await supabaseAdmin.from("claude_chats").select("id, title, updated_at").eq("user_id", uid).order("updated_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ chats: data ?? [] });
}

/** Saves the conversation: updates the chat when an id is given, otherwise starts a new one titled from the first question. */
export async function POST(request: NextRequest) {
  const uid = await userId(request);
  if (!uid) return unauthorised();
  const body = (await request.json().catch(() => ({}))) as { id?: string; turns?: unknown };
  const turns = cleanTurns(body.turns);
  if (!turns.length) return NextResponse.json({ error: "Nothing to save." }, { status: 422 });
  const now = new Date().toISOString();
  if (body.id) {
    const { data, error } = await supabaseAdmin.from("claude_chats").update({ turns, updated_at: now }).eq("id", body.id).eq("user_id", uid).select("id, title, updated_at").maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (data) return NextResponse.json({ chat: data });
    // The chat was deleted in another tab: save it as a new one.
  }
  const title = cleanTitle(turns.find((turn) => turn.role === "user")?.content) || "New chat";
  const { data, error } = await supabaseAdmin.from("claude_chats").insert({ user_id: uid, title, turns, updated_at: now }).select("id, title, updated_at").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ chat: data });
}

/** Renames a chat. */
export async function PATCH(request: NextRequest) {
  const uid = await userId(request);
  if (!uid) return unauthorised();
  const body = (await request.json().catch(() => ({}))) as { id?: string; title?: string };
  const title = cleanTitle(body.title);
  if (!body.id || !title) return NextResponse.json({ error: "Give the chat a name." }, { status: 422 });
  const { data, error } = await supabaseAdmin.from("claude_chats").update({ title }).eq("id", body.id).eq("user_id", uid).select("id, title, updated_at").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
  return NextResponse.json({ chat: data });
}

export async function DELETE(request: NextRequest) {
  const uid = await userId(request);
  if (!uid) return unauthorised();
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing chat." }, { status: 422 });
  const { error } = await supabaseAdmin.from("claude_chats").delete().eq("id", id).eq("user_id", uid);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
