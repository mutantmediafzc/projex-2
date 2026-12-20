"use client";

import { Suspense } from "react";
import Link from "next/link";
import CreativesBoard from "@/components/creatives/CreativesBoard";

export default function CreativesCalendarPage() {
  return (
    <div className="space-y-4">
      <div>
        <Link href="/creatives" className="no-lift text-sm font-semibold text-brand-olive hover:underline">
          ← Creatives
        </Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">All clients calendar</h1>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <CreativesBoard />
      </Suspense>
    </div>
  );
}
