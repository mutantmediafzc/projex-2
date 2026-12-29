"use client";

import { use } from "react";
import { SharedCalendarView } from "./SharedCalendarView";

/** The client's shared calendar link (also served at /seo/view and /email-whatsapp/view). */
export default function SharedCalendarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return <SharedCalendarView token={token} />;
}
