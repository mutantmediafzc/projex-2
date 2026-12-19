import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { MIN_PASSWORD_LENGTH, checkCode, findAccount, normaliseEmail } from "@/lib/passwordReset";

/** Step 3: checks the code again, sets the new password and uses the code up. The page then signs in. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json({ error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` }, { status: 400 });
  }
  const account = await findAccount(normaliseEmail(body.email));
  if (!account.ok) return NextResponse.json({ error: account.error }, { status: account.status });

  const result = await checkCode(account.id, String(body.code ?? "").trim());
  if (result.error || !result.id) return NextResponse.json({ error: result.error }, { status: result.status });

  const { error } = await supabaseAdmin.auth.admin.updateUserById(account.id, { password });
  if (error) return NextResponse.json({ error: error.message || "Could not change the password." }, { status: 400 });

  await supabaseAdmin.from("password_reset_codes").update({ used_at: new Date().toISOString() }).eq("id", result.id);
  return NextResponse.json({ ok: true, email: account.email });
}
