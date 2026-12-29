"use client";

import { Suspense } from "react";
import CalendarSection from "../CalendarSection";

export default function PortalSocialPage() {
  return (
    <Suspense>
      <CalendarSection service="social" />
    </Suspense>
  );
}
