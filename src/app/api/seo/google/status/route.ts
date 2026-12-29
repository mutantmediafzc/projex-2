import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { connectionEmail } from "@/lib/google/oauth";
import { searchConsoleProperties } from "@/lib/google/searchConsole";
import { analyticsProperties } from "@/lib/google/analytics";
import { gbpLocations } from "@/lib/google/businessProfile";

/** GET: which Google account Cream reads through, plus the Search Console and GA4 properties it can see. */
export async function GET(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  if (!data.user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });
  const connection = await connectionEmail();
  if (!connection) return NextResponse.json({ connection: null, searchConsole: [], analytics: [], businessProfile: [] });
  const [sc, ga, gbp] = await Promise.allSettled([searchConsoleProperties(), analyticsProperties(), gbpLocations()]);
  return NextResponse.json({
    connection,
    searchConsole: sc.status === "fulfilled" ? sc.value : [],
    analytics: ga.status === "fulfilled" ? ga.value : [],
    businessProfile: gbp.status === "fulfilled" ? gbp.value : [],
    businessProfileError: gbp.status === "rejected" ? String((gbp.reason as Error)?.message ?? gbp.reason) : null,
    errors: [sc, ga].filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason?.message ?? r)),
  });
}
