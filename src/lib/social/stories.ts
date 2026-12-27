import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { graph } from "@/lib/social/meta";
import { reportPlatforms } from "@/lib/social/insights";

/**
 * Stories disappear after 24 hours and neither Instagram nor Facebook lists past ones, so a job runs every few
 * hours (vercel.json) and records every live story of every client in social_story_log. Each run also refreshes
 * the views and reach of stories still live, so the last capture holds close to their final figures.
 */

type IgStory = { id: string; media_type?: string; permalink?: string; timestamp?: string; thumbnail_url?: string; media_url?: string };
type FbStory = { post_id?: string; id?: string; status?: string; creation_time?: string | number; media_type?: string; url?: string };

async function quietly<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    console.warn("[stories]", e instanceof Error ? e.message : e);
    return undefined;
  }
}

async function instagramStories(projectId: string, ig: string, token: string) {
  const stories = (await quietly(async () => (await graph<{ data?: IgStory[] }>(`${ig}/stories`, { fields: "id,media_type,permalink,timestamp,thumbnail_url,media_url", access_token: token })).data ?? [])) ?? [];
  return Promise.all(
    stories.map(async (s) => {
      const insights = await quietly(async () => (await graph<{ data?: { name: string; values?: { value?: number }[] }[] }>(`${s.id}/insights`, { metric: "views,reach", access_token: token })).data ?? []);
      const value = (name: string) => insights?.find((m) => m.name === name)?.values?.[0]?.value ?? null;
      return {
        platform: "instagram",
        story_id: s.id,
        project_id: projectId,
        media_type: s.media_type ?? null,
        permalink: s.permalink ?? null,
        thumbnail: s.thumbnail_url ?? (s.media_type === "IMAGE" ? s.media_url : null) ?? null,
        posted_at: s.timestamp ?? new Date().toISOString(),
        views: value("views"),
        reach: value("reach"),
        captured_at: new Date().toISOString(),
      };
    }),
  );
}

async function facebookStories(projectId: string, page: string, token: string) {
  const stories = (await quietly(async () => (await graph<{ data?: FbStory[] }>(`${page}/stories`, { access_token: token })).data ?? [])) ?? [];
  return stories
    .map((s) => {
      const created = typeof s.creation_time === "number" ? new Date(s.creation_time * 1000) : s.creation_time ? new Date(/^\d+$/.test(s.creation_time) ? Number(s.creation_time) * 1000 : s.creation_time) : new Date();
      return {
        platform: "facebook",
        story_id: String(s.post_id ?? s.id),
        project_id: projectId,
        media_type: s.media_type ?? null,
        permalink: s.url ?? null,
        thumbnail: null,
        posted_at: created.toISOString(),
        views: null,
        reach: null,
        captured_at: new Date().toISOString(),
      };
    })
    .filter((s) => s.story_id && s.story_id !== "undefined");
}

/** Records the live stories of every active social client. */
export async function captureStories() {
  const { data: projects } = await supabaseAdmin.from("social_projects").select("id").eq("service", "social").eq("status", "active");
  let saved = 0;
  for (const p of projects ?? []) {
    const id = p.id as string;
    const platforms = await reportPlatforms(id);
    const rows = (
      await Promise.all(
        platforms.map(({ platform, conn }) => {
          if (platform === "instagram" && conn.instagram_id && conn.page_token) return instagramStories(id, conn.instagram_id, conn.page_token);
          if (platform === "facebook" && conn.facebook_page_id && conn.page_token) return facebookStories(id, conn.facebook_page_id, conn.page_token);
          return Promise.resolve([]);
        }),
      )
    ).flat();
    if (!rows.length) continue;
    // Keep figures already captured when a later read has none (the story may have expired mid-run).
    const { data: existing } = await supabaseAdmin.from("social_story_log").select("platform, story_id, views, reach").in("story_id", rows.map((r) => r.story_id));
    const merged = rows.map((r) => {
      const before = existing?.find((e) => e.platform === r.platform && e.story_id === r.story_id);
      return { ...r, views: r.views ?? before?.views ?? null, reach: r.reach ?? before?.reach ?? null };
    });
    const { error } = await supabaseAdmin.from("social_story_log").upsert(merged, { onConflict: "platform,story_id" });
    if (error) console.warn("[stories] save", error.message);
    else saved += merged.length;
  }
  return { projects: projects?.length ?? 0, stories: saved };
}

/** Stories recorded for a client in a month (Dubai time), per platform. */
export async function storiesInMonth(projectId: string, month: string) {
  const [y, m] = month.split("-").map(Number);
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}`;
  const { data } = await supabaseAdmin
    .from("social_story_log")
    .select("platform, views, reach")
    .eq("project_id", projectId)
    .gte("posted_at", `${month}-01T00:00:00+04:00`)
    .lt("posted_at", `${next}-01T00:00:00+04:00`);
  const out: Record<string, { count: number; views: number; reach: number }> = {};
  for (const r of data ?? []) {
    const k = r.platform as string;
    out[k] ??= { count: 0, views: 0, reach: 0 };
    out[k].count += 1;
    out[k].views += Number(r.views ?? 0);
    out[k].reach += Number(r.reach ?? 0);
  }
  return out;
}
