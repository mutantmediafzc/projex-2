/**
 * Cream's Dropbox app: "Cream by Mutant Media X Drive" (Full Dropbox), owned by the X Drive team (dropbox.user@atexinternational.com).
 * The app key is public (it is sent to the browser during sign-in), so it lives here rather than in env vars.
 */
export const DROPBOX_APP_KEY = "4i9aa3ntbwyjl9f";

/** The one folder people pick creatives from (team space). Cream's Dropbox browser opens here and stays inside it. */
export const DROPBOX_ROOT_FOLDER = "/Asset Creation";

/** True when a Dropbox path is the picker folder or inside it (Dropbox paths are case-insensitive). */
export function insidePickerFolder(path: string) {
  const p = path.toLowerCase().replace(/\/+$/, "");
  const root = DROPBOX_ROOT_FOLDER.toLowerCase();
  return p === root || p.startsWith(`${root}/`);
}
