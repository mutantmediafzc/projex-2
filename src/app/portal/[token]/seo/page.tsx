"use client";

import { Suspense } from "react";
import CalendarSection from "../CalendarSection";

export default function PortalSeoPage() {
  return (
    <Suspense>
      <CalendarSection service="seo" />
    </Suspense>
  );
}
