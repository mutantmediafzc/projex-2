"use client";

import { use } from "react";
import StrategyView from "@/app/seo/[id]/strategy/[month]/StrategyView";

/** The client's read-only view of one published monthly strategy, opened from their shared link's Strategy tab. */
export default function SharedStrategyPage({ params }: { params: Promise<{ token: string; month: string }> }) {
  const { token, month } = use(params);
  return <StrategyView month={month} shareToken={token} />;
}
