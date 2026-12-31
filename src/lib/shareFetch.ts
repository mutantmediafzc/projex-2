/**
 * Fetches for the client portal's documents (/api/share/calendar/...). Cream's own print pages set the
 * signed-in user's token, so the same documents can also show drafts the client can't see yet.
 */
let staffToken: string | null = null;

export function setShareAuth(token: string | null) {
  staffToken = token;
}

export function shareFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (staffToken) headers.set("Authorization", `Bearer ${staffToken}`);
  return fetch(url, { cache: "no-store", ...init, headers });
}
