"use client";

import { use } from "react";
import ReportView from "./ReportView";

export default function ReportPage({ params }: { params: Promise<{ id: string; month: string }> }) {
  const { id, month } = use(params);
  return <ReportView id={id} month={month} />;
}
