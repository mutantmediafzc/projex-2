import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function currentUser(request: NextRequest) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const { data } = await supabaseAdmin.auth.getUser(token);
  return data.user ?? null;
}

async function isAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("users").select("role").eq("id", userId).maybeSingle();
  const role = String(data?.role || "").toLowerCase();
  return role === "admin" || role === "super_admin" || role === "owner";
}

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  let query = supabaseAdmin.from("public_holidays").select("id, name, holiday_date").order("holiday_date");
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (from) query = query.gte("holiday_date", from);
  if (to) query = query.lte("holiday_date", to);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ holidays: data ?? [] });
}

export async function POST(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: "Only Admins and Super Admins can add public holidays." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  const date = String(body.date || "");
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "A name and a date are required." }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("public_holidays")
    .insert({ name, holiday_date: date, created_by: user.id })
    .select("id, name, holiday_date")
    .single();
  if (error) {
    const duplicate = error.code === "23505";
    return NextResponse.json({ error: duplicate ? "There is already a public holiday on that date." : error.message }, { status: duplicate ? 409 : 500 });
  }
  return NextResponse.json({ holiday: data });
}

export async function DELETE(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: "Only Admins and Super Admins can remove public holidays." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  const { error } = await supabaseAdmin.from("public_holidays").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
