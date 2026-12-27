"use client";

import { use } from "react";
import SocialReportView from "./SocialReportView";

export default function SocialReportPage({ params }: { params: Promise<{ id: string; month: string }> }) {
  const { id, month } = use(params);
  return <SocialReportView id={id} month={month} />;
}
