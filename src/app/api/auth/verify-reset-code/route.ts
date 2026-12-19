import { NextRequest, NextResponse } from "next/server";
import { checkCode, findAccount, normaliseEmail } from "@/lib/passwordReset";

/** Step 2: confirms the code before the new password is chosen. The code stays valid for step 3. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const account = await findAccount(normaliseEmail(body.email));
  if (!account.ok) return NextResponse.json({ error: account.error }, { status: account.status });
  const result = await checkCode(account.id, String(body.code ?? "").trim());
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
