import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { dropboxSaveFile, DropboxNeedsReconnect } from "@/lib/dropboxServer";

/**
 * Three months after a post went out, its creatives move from Cream's storage to Dropbox to save space.
 *
 * Each file uploaded to Cream (social-media bucket, social-posts/...) is copied into the connected Dropbox under
 * "/Cream Archive/<client>/<month>/", every post that uses it is switched to the Dropbox link, and only then is
 * Cream's copy deleted. The temporary copies made for Meta while publishing (social-publish/..., needed for a
 * few hours) are cleared after two days. jsonb "contains" filters go as JSON text (supabase-js would send a
 * Postgres array literal, which jsonb rejects).
 */

const ARCHIVE_AFTER_MONTHS = 3;
const STAGED_KEEP_MS = 2 * 24 * 60 * 60 * 1000;
const TIME_BUDGET_MS = 240_000;

type MediaItem = { url: string; type?: string; [k: string]: unknown };
type Row = {
  id: string;
  project_id: string;
  scheduled_date: string | null;
  video_url: string | null;
  image_asset_url: string | null;
  media_urls: MediaItem[] | null;
  publish_results: Record<string, { status?: string; at?: string }> | null;
};

/** The bucket and object path of a Cream storage address, for the files this job may move. */
function storedFile(url: string | null | undefined) {
  if (!url) return null;
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/([^?#]+)/);
  if (!m || m[1] !== "social-media" || !m[2].startsWith("social-posts/")) return null;
  return { bucket: m[1], path: decodeURIComponent(m[2]) };
}

/** When the post last went out: its latest successful publish, or its date for posts marked published by hand. */
function postedAt(row: Row) {
  const times = Object.values(row.publish_results ?? {})
    .filter((r) => r?.status === "published" && r.at)
    .map((r) => new Date(r.at!).getTime());
  if (times.length) return Math.max(...times);
  return row.scheduled_date ? new Date(row.scheduled_date).getTime() : Date.now();
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Client";

async function clientNames() {
  const { data } = await supabaseAdmin.from("social_projects").select("id, name, company:companies(name)");
  const names = new Map<string, string>();
  for (const c of data ?? []) {
    const company = (Array.isArray(c.company) ? c.company[0] : c.company) as { name?: string } | null;
    names.set(c.id as string, company?.name || (c.name as string) || "Client");
  }
  return names;
}

/** Points every post that uses `from` at `to` (video, cover and the media list). */
async function relink(from: string, to: string) {
  const swap = (v: string | null) => (v === from ? to : v);
  const [a, b] = await Promise.all([
    supabaseAdmin.from("social_posts").select("id, video_url, image_asset_url, media_urls").or(`video_url.eq."${from}",image_asset_url.eq."${from}"`),
    supabaseAdmin.from("social_posts").select("id, video_url, image_asset_url, media_urls").filter("media_urls", "cs", JSON.stringify([{ url: from }])),
  ]);
  if (a.error || b.error) throw new Error((a.error ?? b.error)!.message);
  const rows = new Map<string, Pick<Row, "id" | "video_url" | "image_asset_url" | "media_urls">>();
  for (const r of [...(a.data ?? []), ...(b.data ?? [])]) rows.set(r.id as string, r as Row);
  for (const r of rows.values()) {
    const { error } = await supabaseAdmin
      .from("social_posts")
      .update({
        video_url: swap(r.video_url),
        image_asset_url: swap(r.image_asset_url),
        media_urls: (r.media_urls ?? []).map((m) => (m?.url === from ? { ...m, url: to } : m)),
      })
      .eq("id", r.id);
    if (error) throw new Error(error.message);
  }
  return rows.size;
}

/** Clears the copies made for Meta while publishing, once they are two days old. */
async function clearStaged(deadline: number) {
  let removed = 0;
  for (const bucket of ["social-media", "project-files"]) {
    const { data: folders } = await supabaseAdmin.storage.from(bucket).list("social-publish", { limit: 1000 });
    for (const folder of folders ?? []) {
      if (Date.now() > deadline) return removed;
      const dir = `social-publish/${folder.name}`;
      const { data: files } = await supabaseAdmin.storage.from(bucket).list(dir, { limit: 1000 });
      const old = (files ?? []).filter((f) => f.id && Date.now() - new Date(f.created_at ?? Date.now()).getTime() > STAGED_KEEP_MS).map((f) => `${dir}/${f.name}`);
      if (!old.length) continue;
      const { error } = await supabaseAdmin.storage.from(bucket).remove(old);
      if (!error) removed += old.length;
    }
  }
  return removed;
}

export async function archivePublishedMedia() {
  const started = Date.now();
  const deadline = started + TIME_BUDGET_MS;
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - ARCHIVE_AFTER_MONTHS);

  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from("social_posts")
      .select("id, project_id, scheduled_date, video_url, image_asset_url, media_urls, publish_results")
      .eq("workflow_status", "published")
      .lt("scheduled_date", cutoff.toISOString())
      .order("scheduled_date")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < 1000) break;
  }
  const due = rows.filter((r) => postedAt(r) < cutoff.getTime());

  const names = await clientNames();
  const done = new Set<string>();
  let moved = 0;
  let postsUpdated = 0;
  const failed: string[] = [];
  let needsReconnect = false;

  outer: for (const row of due) {
    const urls = [row.video_url, row.image_asset_url, ...(row.media_urls ?? []).map((m) => m?.url)].filter((u): u is string => !!storedFile(u));
    for (const url of urls) {
      if (done.has(url)) continue;
      if (Date.now() > deadline) break outer;
      done.add(url);
      const file = storedFile(url)!;
      try {
        const { data: blob, error } = await supabaseAdmin.storage.from(file.bucket).download(file.path);
        if (error || !blob) throw new Error(error?.message ?? "Missing in storage");
        const month = new Date(postedAt(row)).toISOString().slice(0, 7);
        const name = file.path.split("/").pop()!;
        const link = await dropboxSaveFile(`/Cream Archive/${safe(names.get(row.project_id) ?? "Client")}/${month}/${row.id.slice(0, 8)}-${name}`, Buffer.from(await blob.arrayBuffer()));
        postsUpdated += await relink(url, link);
        // Cream's copy goes only once no post points at it any more.
        const { count } = await supabaseAdmin.from("social_posts").select("id", { count: "exact", head: true }).or(`video_url.eq."${url}",image_asset_url.eq."${url}"`);
        const { count: inList } = await supabaseAdmin.from("social_posts").select("id", { count: "exact", head: true }).filter("media_urls", "cs", JSON.stringify([{ url }]));
        if (!count && !inList) await supabaseAdmin.storage.from(file.bucket).remove([file.path]);
        moved += 1;
      } catch (e) {
        if (e instanceof DropboxNeedsReconnect) {
          needsReconnect = true;
          break outer;
        }
        failed.push(`${row.id}: ${e instanceof Error ? e.message : String(e)}`);
        console.error("[archive-media]", row.id, e);
      }
    }
  }

  const stagedRemoved = await clearStaged(deadline + 30_000);
  return { due: due.length, moved, postsUpdated, failed: failed.slice(0, 20), needsReconnect, stagedRemoved, seconds: Math.round((Date.now() - started) / 1000) };
}
