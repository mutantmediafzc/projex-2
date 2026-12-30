"use client";

import { SharedCalendarView } from "@/app/social-media/view/[token]/SharedCalendarView";
import type { PortalApproval } from "@/lib/portal";
import { usePortal } from "./portalData";

/** Opens a post, article or campaign waiting for approval in its window over the current page (Home, Approvals). */
export function OpenApproval({ approval, onClose }: { approval: PortalApproval; onClose: () => void }) {
  const { data, reload } = usePortal();
  const calendar = data?.calendars.find((c) => c.id === approval.calendarId);
  if (!calendar) return null;
  const q = new URLSearchParams();
  if (approval.date) q.set("month", approval.date.slice(0, 7));
  q.set("open", approval.id);
  return (
    <SharedCalendarView
      key={approval.id}
      token={calendar.token}
      embedded
      panelOnly
      link={`?${q.toString()}`}
      onClose={() => {
        reload();
        onClose();
      }}
    />
  );
}
