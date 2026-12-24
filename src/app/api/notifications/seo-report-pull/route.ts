import { NextRequest, NextResponse } from "next/server";
import { pullAllClients } from "@/lib/seoMonthlyPull";

export const maxDuration = 300;

/** 4th of each month, 07:00 Dubai (vercel.json), once Google's figures have settled: save last month's figures for every active SEO & GEO client. */
async function run(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const now = new Date();
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const month = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
  return NextResponse.json({ month, clients: await pullAllClients(month) });
}

export const GET = run;
export const POST = run;
