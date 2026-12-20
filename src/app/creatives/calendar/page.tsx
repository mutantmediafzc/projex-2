"use client";

import { Suspense } from "react";
import CreativesBoard from "@/components/creatives/CreativesBoard";

export default function CreativesCalendarPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
      <CreativesBoard />
    </Suspense>
  );
}
