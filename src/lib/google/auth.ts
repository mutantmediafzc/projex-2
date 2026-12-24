import { createSign } from "crypto";
import { connectionAccessToken } from "@/lib/google/oauth";

/**
 * Server-only: an access token for reading client Google data.
 * First choice: the Google account connected once in Cream (Mutant's production login), which
 * already sees every client property. Fallback: Cream's service account.
 * GOOGLE_SERVICE_ACCOUNT_JSON holds the service account key file (raw JSON or base64 of it).
 * The service account must be added as a user on each client's Search Console property and GA4 property.
 */

type ServiceAccount = { client_email: string; private_key: string };

let cached: { key: string; token: string; expires: number } | null = null;

function serviceAccount(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("Google is not connected yet: GOOGLE_SERVICE_ACCOUNT_JSON is missing from Cream's settings.");
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const parsed = JSON.parse(text) as ServiceAccount;
  if (!parsed.client_email || !parsed.private_key) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not a service account key.");
  return parsed;
}

export function serviceAccountEmail() {
  try {
    return serviceAccount().client_email;
  } catch {
    return null;
  }
}

const b64url = (input: string | Buffer) => Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

export async function googleAccessToken(scopes: string[]) {
  const connected = await connectionAccessToken();
  if (connected) return connected;
  const key = scopes.slice().sort().join(" ");
  if (cached && cached.key === key && cached.expires > Date.now() + 60_000) return cached.token;
  const account = serviceAccount();
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: account.client_email, scope: key, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = b64url(signer.sign(account.private_key));
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${signature}` }),
  });
  const payload = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !payload.access_token) throw new Error(`Google sign-in failed: ${payload.error_description ?? response.status}`);
  cached = { key, token: payload.access_token, expires: Date.now() + (payload.expires_in ?? 3600) * 1000 };
  return payload.access_token;
}

export const SCOPES = {
  searchConsole: "https://www.googleapis.com/auth/webmasters.readonly",
  analytics: "https://www.googleapis.com/auth/analytics.readonly",
};
