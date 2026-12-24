"use client";

import { use } from "react";
import ReportView from "@/app/seo/[id]/report/[month]/ReportView";

/** The client's read-only view of one monthly report, opened from their shared link's Reports tab. */
export default function SharedReportPage({ params }: { params: Promise<{ token: string; month: string }> }) {
  const { token, month } = use(params);
  return <ReportView month={month} shareToken={token} />;
}
