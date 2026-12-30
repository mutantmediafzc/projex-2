import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { findPortal } from "@/lib/portal";

export const dynamic = "force-dynamic";

/**
 * Public: a profile picture for one of the company's people (?person=id). The portal has already turned it into a
 * 100x100 WebP; this stores it and sets it on the person.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company, error, status } = await findPortal(token);
  if (!company) return NextResponse.json({ error }, { status });
  const personId = request.nextUrl.searchParams.get("person") ?? "";
  const { data: own } = await supabaseAdmin.from("contacts").select("id").eq("id", personId).eq("company_id", company.id).maybeSingle();
  if (!own) return NextResponse.json({ error: "This person isn't part of your company." }, { status: 404 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || file.type !== "image/webp" || file.size > 200_000) return NextResponse.json({ error: "Choose a photo (it's resized for you)." }, { status: 400 });

  const path = `contact-avatars/${personId}-${Date.now()}.webp`;
  const upload = await supabaseAdmin.storage.from("project-files").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: "image/webp", upsert: true });
  if (upload.error) return NextResponse.json({ error: "Couldn't upload the photo." }, { status: 500 });
  const url = supabaseAdmin.storage.from("project-files").getPublicUrl(path).data.publicUrl;
  const { error: saveError } = await supabaseAdmin.from("contacts").update({ avatar_url: url }).eq("id", personId);
  if (saveError) return NextResponse.json({ error: "Profile pictures aren't switched on yet. Ask your account manager." }, { status: 500 });
  return NextResponse.json({ ok: true, url });
}
