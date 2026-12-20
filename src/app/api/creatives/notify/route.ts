import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/notify";
import { CREATIVE_REQUEST_NOTIFY_EMAILS, creativeReference, creativeTypeMeta, formatCreativeDate } from "@/lib/creatives";

/** Signed-in: tells the creative traffic coordinator (Raven) that a new creative request was added. */
export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "Missing request." }, { status: 400 });

  const [briefRes, recipientsRes, meRes] = await Promise.all([
    supabaseAdmin.from("creative_briefs").select("id, req_no, company_id, request_type, title, final_due, company:companies(name)").eq("id", id).maybeSingle(),
    supabaseAdmin.from("users").select("id").in("email", CREATIVE_REQUEST_NOTIFY_EMAILS).or("is_active.is.null,is_active.eq.true"),
    supabaseAdmin.from("users").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  const brief = briefRes.data;
  if (!brief) return NextResponse.json({ error: "Request not found." }, { status: 404 });
  const company = (Array.isArray(brief.company) ? brief.company[0] : brief.company) as { name?: string } | null;
  const by = (meRes.data?.full_name as string | null) ?? null;

  const sent = await notifyUsers(
    (recipientsRes.data ?? []).map((row) => row.id as string),
    {
      name: `New creative request: ${brief.title as string}`,
      content: `${by ?? "Someone"} added a ${creativeTypeMeta(brief.request_type as string).label} request for ${company?.name ?? "a client"} (${creativeReference({ req_no: brief.req_no as number })}). Final due ${formatCreativeDate(brief.final_due as string)}.`,
      source: "creative",
      link: `/creatives/${brief.company_id as string}?request=${brief.id as string}`,
      createdByName: by,
    },
    { exclude: user.id },
  );
  return NextResponse.json({ sent });
}
