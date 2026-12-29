"use client";

import { Suspense } from "react";
import CalendarSection from "../CalendarSection";

export default function PortalEmailPage() {
  return (
    <Suspense>
      <CalendarSection service="email" />
    </Suspense>
  );
}
