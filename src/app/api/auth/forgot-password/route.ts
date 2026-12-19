import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CODE_TTL_MINUTES, RESEND_AFTER_SECONDS, findAccount, hashCode, newCode, normaliseEmail, sendCodeEmail } from "@/lib/passwordReset";

/** Step 1: checks the account and emails a 6-digit code. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const account = await findAccount(normaliseEmail(body.email));
  if (!account.ok) return NextResponse.json({ error: account.error }, { status: account.status });

  const { data: recent } = await supabaseAdmin
    .from("password_reset_codes")
    .select("created_at")
    .eq("user_id", account.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (recent) {
    const wait = RESEND_AFTER_SECONDS - Math.floor((Date.now() - new Date(recent.created_at).getTime()) / 1000);
    if (wait > 0) return NextResponse.json({ error: `A code was just sent. You can ask for another in ${wait} seconds.`, retryAfter: wait }, { status: 429 });
  }

  // Only the newest code works.
  await supabaseAdmin.from("password_reset_codes").update({ used_at: new Date().toISOString() }).eq("user_id", account.id).is("used_at", null);

  const code = newCode();
  const { data: row, error } = await supabaseAdmin
    .from("password_reset_codes")
    .insert({ user_id: account.id, email: account.email, code_hash: hashCode(code, account.id), expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60_000).toISOString() })
    .select("id")
    .single();
  if (error || !row) return NextResponse.json({ error: "Could not create a code. Try again." }, { status: 500 });

  try {
    await sendCodeEmail({ email: account.email, name: account.name }, code);
  } catch (sendError) {
    console.error("Password reset email failed", sendError);
    await supabaseAdmin.from("password_reset_codes").delete().eq("id", row.id);
    return NextResponse.json({ error: "We couldn't send the email. Try again in a minute." }, { status: 502 });
  }

  return NextResponse.json({ ok: true, expiresInMinutes: CODE_TTL_MINUTES });
}
