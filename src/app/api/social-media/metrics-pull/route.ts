import { NextRequest, NextResponse } from "next/server";
import { refreshAll } from "@/lib/social/insights";
import { refreshCompetitors } from "@/lib/social/competitors";

export const maxDuration = 300;

/** Nightly (vercel.json): refreshes every active social client's monthly figures from its connected accounts. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await refreshAll();
    // Competitor watch: the same months, for every client that watches someone.
    for (const id of result.clients) for (const m of result.months) await refreshCompetitors(id, m).catch((e) => console.warn("[competitors]", e instanceof Error ? e.message : e));
    return NextResponse.json({ clients: result.clients.length, months: result.months });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
