import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const maxDuration = 60;

/**
 * One-off Milanote import. The Milanote tab posts a board it has read (cards, tables, images) and
 * Cream recreates it as a Board and links it to the posts that point at that Milanote board.
 * Guarded by a key kept in integration_settings ("board_import_key"); delete the key to switch it off.
 */
const ORIGIN = "https://app.milanote.com";
const BUCKET = "board-images";

function cors(response: NextResponse) {
  response.headers.set("Access-Control-Allow-Origin", ORIGIN);
  response.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "content-type, x-import-key");
  response.headers.set("Vary", "Origin");
  return response;
}

export function OPTIONS() {
  return cors(new NextResponse(null, { status: 204 }));
}

type IncomingElement = {
  ref: string;
  parentRef?: string | null;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  content?: string;
  color?: string;
  z?: number;
  metadata?: Record<string, unknown>;
  /** data:image/...;base64,... read in the Milanote tab; stored in Supabase Storage. */
  imageData?: string | null;
};

const ALLOWED = new Set(["note", "text-header", "text-paragraph", "text-sentence", "image", "todo", "column", "color-swatch", "rectangle", "circle", "line", "arrow", "container", "audio", "video", "table"]);

async function keyMatches(given: string | null) {
  if (!given) return false;
  const { data } = await supabaseAdmin.from("integration_settings").select("value").eq("key", "board_import_key").maybeSingle();
  const expected = (data?.value as string | undefined) ?? "";
  if (!expected || expected.length !== given.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

export async function POST(request: NextRequest) {
  if (!(await keyMatches(request.headers.get("x-import-key")))) return cors(NextResponse.json({ error: "Not allowed" }, { status: 401 }));

  const body = (await request.json().catch(() => null)) as { milanoteId?: string; name?: string; elements?: IncomingElement[]; upload?: string } | null;
  const milanoteId = (body?.milanoteId ?? "").replace(/[^A-Za-z0-9]/g, "");

  // Step 1: pictures come one at a time (keeps each request under Vercel's size limit).
  if (body?.upload) {
    const match = /^data:(image\/[a-z+.-]+);base64,(.*)$/i.exec(body.upload);
    if (!match || !milanoteId) return cors(NextResponse.json({ error: "Not a picture" }, { status: 400 }));
    const extension = match[1].split("/")[1].replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "png";
    const path = `milanote/${milanoteId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, Buffer.from(match[2], "base64"), { contentType: match[1], upsert: true });
    if (error) return cors(NextResponse.json({ error: error.message }, { status: 500 }));
    return cors(NextResponse.json({ url: supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }));
  }

  const elements = Array.isArray(body?.elements) ? body!.elements! : [];
  if (!milanoteId || !elements.length) return cors(NextResponse.json({ error: "Nothing to import" }, { status: 400 }));
  const sourceUrl = `https://app.milanote.com/${milanoteId}`;

  // Posts not live yet that point at this Milanote board.
  const { data: allPosts } = await supabaseAdmin.rpc("posts_for_milanote", { mid: milanoteId });
  const postList = (allPosts ?? []) as { id: string; danote_board_id: string | null; subject: string | null }[];

  // One Cream board per Milanote board: reuse it if it was imported before.
  const { data: existing } = await supabaseAdmin.from("danote_boards").select("id").eq("source_url", sourceUrl).maybeSingle();
  let boardId = existing?.id as string | undefined;
  if (boardId) {
    await supabaseAdmin.from("danote_elements").delete().eq("board_id", boardId);
  } else {
    const { data: board, error } = await supabaseAdmin
      .from("danote_boards")
      .insert({ name: (body?.name || "Untitled").slice(0, 200), description: "Imported from Milanote", source_url: sourceUrl, thumbnail_color: "from-brand-olive to-brand-olive" })
      .select("id")
      .single();
    if (error || !board) return cors(NextResponse.json({ error: error?.message ?? "Could not make the board" }, { status: 500 }));
    boardId = board.id as string;
  }

  // Images go to storage; the card keeps the public URL.
  const ids = new Map(elements.map((el) => [el.ref, crypto.randomUUID()]));
  const rows = [];
  let imageCount = 0;
  for (const el of elements) {
    const type = ALLOWED.has(el.type) ? el.type : "note";
    let content = String(el.content ?? "");
    if (type === "image" && el.imageData?.startsWith("data:image/")) {
      const match = /^data:(image\/[a-z+.-]+);base64,(.*)$/i.exec(el.imageData);
      if (match) {
        const extension = match[1].split("/")[1].replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "png";
        const path = `${boardId}/${ids.get(el.ref)}.${extension}`;
        const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, Buffer.from(match[2], "base64"), { contentType: match[1], upsert: true });
        if (!error) {
          content = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
          imageCount += 1;
        }
      }
    }
    // Cards with pictures inside them (e.g. CAM A / CAM B): upload each and keep the URLs on the card.
    let metadata: Record<string, unknown> = { ...(el.metadata ?? {}) };
    const pictures = Array.isArray(metadata.imagesData) ? (metadata.imagesData as { label?: string; data?: string }[]) : [];
    if (pictures.length) {
      const images: { label?: string; url: string }[] = [];
      for (const [index, picture] of pictures.entries()) {
        const match = /^data:(image\/[a-z+.-]+);base64,(.*)$/i.exec(picture.data ?? "");
        if (!match) continue;
        const extension = match[1].split("/")[1].replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "png";
        const path = `${boardId}/${ids.get(el.ref)}-${index}.${extension}`;
        const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, Buffer.from(match[2], "base64"), { contentType: match[1], upsert: true });
        if (!error) {
          images.push({ label: picture.label, url: supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl });
          imageCount += 1;
        }
      }
      metadata = { ...metadata, images: [...(Array.isArray(metadata.images) ? (metadata.images as typeof images) : []), ...images] };
    }
    delete metadata.imagesData;
    rows.push({
      id: ids.get(el.ref),
      board_id: boardId,
      type,
      x: Math.round(Number(el.x) || 0),
      y: Math.round(Number(el.y) || 0),
      width: Math.max(20, Math.round(Number(el.width) || 240)),
      height: Math.max(20, Math.round(Number(el.height) || 120)),
      content,
      color: el.color || (type === "image" ? "transparent" : "#ffffff"),
      locked: false,
      z_index: Number(el.z) || 1,
      parent_id: el.parentRef ? ids.get(el.parentRef) ?? null : null,
      metadata,
    });
  }
  rows.sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0));
  const { error: insertError } = await supabaseAdmin.from("danote_elements").insert(rows);
  if (insertError) return cors(NextResponse.json({ error: insertError.message }, { status: 500 }));

  // Link the posts that don't have a board yet.
  const toLink = postList.filter((post) => !post.danote_board_id).map((post) => post.id as string);
  if (toLink.length) await supabaseAdmin.from("social_posts").update({ danote_board_id: boardId }).in("id", toLink);

  return cors(
    NextResponse.json({
      boardId,
      cards: rows.length,
      images: imageCount,
      linked: postList.filter((post) => !post.danote_board_id).map((post) => post.subject),
      alreadyLinked: postList.filter((post) => post.danote_board_id).map((post) => post.subject),
    }),
  );
}
