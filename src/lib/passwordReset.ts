import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** How long a code works, how many wrong tries it allows, and how often a new one can be sent. */
export const CODE_TTL_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
export const RESEND_AFTER_SECONDS = 60;
export const MIN_PASSWORD_LENGTH = 8;

const SENDER = { name: "Cream", email: "marketing@mutant.ae" };

export function normaliseEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function newCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCode(code: string, userId: string) {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "cream").update(`${userId}:${code}`).digest("hex");
}

export function codesMatch(code: string, userId: string, storedHash: string) {
  const a = Buffer.from(hashCode(code, userId), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

type Account =
  | { ok: true; id: string; email: string; name: string }
  | { ok: false; status: number; error: string };

/** Finds the Cream user for an email and refuses unknown or deactivated accounts. */
export async function findAccount(email: string): Promise<Account> {
  if (!email || !email.includes("@")) return { ok: false, status: 400, error: "Enter your email address." };
  const { data: user } = await supabaseAdmin.from("users").select("id, email, full_name, is_active").ilike("email", email).maybeSingle();
  if (!user) return { ok: false, status: 404, error: "This user does not exist." };
  if (user.is_active === false) return { ok: false, status: 403, error: "This user is deactivated. Ask an admin to reactivate your account." };
  return { ok: true, id: user.id, email: user.email, name: user.full_name || "" };
}

/** Latest code for this account that is still unused and in date. */
export async function currentCode(userId: string) {
  const { data } = await supabaseAdmin
    .from("password_reset_codes")
    .select("id, code_hash, attempts, expires_at")
    .eq("user_id", userId)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

/** Checks a code, counting the attempt. Returns an error message, or null when the code is right. */
export async function checkCode(userId: string, code: string) {
  if (!/^\d{6}$/.test(code)) return { error: "Enter the 6-digit code from the email.", status: 400 };
  const row = await currentCode(userId);
  if (!row) return { error: "This code has expired. Ask for a new one.", status: 410 };
  if (row.attempts >= MAX_ATTEMPTS) return { error: "Too many wrong tries. Ask for a new code.", status: 429 };
  if (!codesMatch(code, userId, row.code_hash)) {
    await supabaseAdmin.from("password_reset_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    return { error: left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Ask for a new code.", status: 400 };
  }
  return { error: null, status: 200, id: row.id };
}

/** Sends the code through Brevo from the verified mutant.ae sender. */
export async function sendCodeEmail(to: { email: string; name: string }, code: string) {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) throw new Error("Email is not set up (BREVO_API_KEY missing).");
  const firstName = to.name.split(" ")[0] || "there";
  const html = `<!doctype html><html><body style="margin:0;background:#f5efe4;font-family:Inter,Arial,sans-serif;color:#2b1d14">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:16px;border:1px solid #e7ddcc;padding:32px">
<tr><td style="font-size:22px;font-weight:800;letter-spacing:-0.5px;padding-bottom:20px">cream</td></tr>
<tr><td style="font-size:15px;line-height:22px;padding-bottom:16px">Hi ${firstName}, use this code to reset your Cream password:</td></tr>
<tr><td style="font-size:32px;font-weight:700;letter-spacing:8px;padding:12px 0 20px">${code}</td></tr>
<tr><td style="font-size:13px;line-height:20px;color:#7a6a58">It works for ${CODE_TTL_MINUTES} minutes. If you didn't ask to reset your password, ignore this email and your password stays the same.</td></tr>
</table></td></tr></table></body></html>`;
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: SENDER,
      to: [{ email: to.email, name: to.name || undefined }],
      subject: `${code} is your Cream reset code`,
      htmlContent: html,
      textContent: `Hi ${firstName}, your Cream password reset code is ${code}. It works for ${CODE_TTL_MINUTES} minutes. If you didn't ask for it, ignore this email.`,
      tags: ["cream-password-reset"],
    }),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Brevo ${response.status}: ${body.slice(0, 200)}`);
  }
}
