import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { requestUser } from "@/lib/requestUser";

/** Active team members for the Directory page. Signed-in staff only. */
export async function GET(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const { data, error } = await supabaseAdmin
    .from("users")
    .select("id, username, full_name, designation, email, mobile, linkedin_url, avatar_url")
    .or("is_active.is.null,is_active.eq.true")
    .order("full_name");
  if (error) return NextResponse.json({ error: "Could not load the directory." }, { status: 500 });
  return NextResponse.json({ people: data ?? [] });
}
