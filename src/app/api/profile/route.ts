import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { requestUser } from "@/lib/requestUser";

const FIELDS = "username, full_name, job_title, email, mobile, linkedin_url, avatar_url";

/** The signed-in user's own directory details. */
export async function GET(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { data } = await supabaseAdmin.from("users").select(FIELDS).eq("id", user.id).maybeSingle();
  return NextResponse.json({ profile: data ?? null });
}

function clean(value: unknown, max: number) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed === "" ? null : trimmed;
}

/**
 * Updates the signed-in user's own name, job title, mobile and LinkedIn.
 * A changed name regenerates the username (first name + last name, lower case).
 * The profile photo is saved here too, so the photo shown across Cream (users.avatar_url) is the one just uploaded.
 */
export async function PATCH(request: NextRequest) {
  const user = await requestUser(request);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const update: Record<string, string | null> = {};

  const jobTitle = clean(body.job_title, 120);
  if (jobTitle !== undefined) {
    update.job_title = jobTitle;
    // Older screens read designation; keep it the same as the one Job title.
    update.designation = jobTitle;
  }

  const mobile = clean(body.mobile, 40);
  if (mobile !== undefined) {
    if (mobile && !/^\+?[0-9 ()-]{7,20}$/.test(mobile)) {
      return NextResponse.json({ error: "Enter the mobile number with digits only, for example +971 50 123 4567." }, { status: 400 });
    }
    update.mobile = mobile;
  }

  let linkedin = clean(body.linkedin_url, 300);
  if (linkedin !== undefined) {
    if (linkedin) {
      if (!/^https?:\/\//i.test(linkedin)) linkedin = `https://${linkedin}`;
      let host = "";
      try { host = new URL(linkedin).hostname.toLowerCase(); } catch { /* handled below */ }
      if (!host.endsWith("linkedin.com")) {
        return NextResponse.json({ error: "Enter a LinkedIn profile link, for example linkedin.com/in/your-name." }, { status: 400 });
      }
    }
    update.linkedin_url = linkedin;
  }

  if (body.avatar_url === null) update.avatar_url = null;
  else if (typeof body.avatar_url === "string") {
    // Only photos in this project's user-avatar bucket.
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/user-avatar/`;
    if (!body.avatar_url.startsWith(base)) return NextResponse.json({ error: "That photo could not be saved." }, { status: 400 });
    update.avatar_url = body.avatar_url.slice(0, 500);
  }

  const fullName = clean(body.full_name, 120);
  if (fullName) {
    const { data: current } = await supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle();
    if (current?.full_name !== fullName) {
      update.full_name = fullName;
      update.username = null; // the database trigger builds the new username from the name
    }
  }

  if (Object.keys(update).length === 0) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });

  const { data, error } = await supabaseAdmin.from("users").update(update).eq("id", user.id).select(FIELDS).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not save your details. Try again." }, { status: 500 });
  return NextResponse.json({ profile: data });
}
