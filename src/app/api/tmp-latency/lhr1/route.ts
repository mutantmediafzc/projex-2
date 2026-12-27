import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const preferredRegion = "lhr1";
export const dynamic = "force-dynamic";

/** Temporary: time a few tiny database reads from this region. Returns timings only. */
export async function GET() {
  const times: number[] = [];
  for (let i = 0; i < 4; i++) {
    const t = Date.now();
    await supabaseAdmin.from("users").select("id").limit(1);
    times.push(Date.now() - t);
  }
  return NextResponse.json({ region: process.env.VERCEL_REGION ?? null, times });
}
