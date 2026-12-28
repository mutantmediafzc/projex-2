"use client";

import { useRealUserRole } from "@/app/profile/hooks/useUserRole";
import { ROLE_LABEL } from "@/lib/roles";
import { stopViewAs, useViewAs } from "@/lib/viewAs";

/** Shown while an Owner is previewing Cream as someone else (User Management > View as). */
export default function ViewAsBanner() {
  const { isOwner } = useRealUserRole();
  const person = useViewAs();
  if (!isOwner || !person) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
      <span>
        Viewing as <strong>{person.name}</strong> ({ROLE_LABEL[person.role]}): pages and features follow their access. You are still signed in as yourself, so
        anything you save is saved as you.
      </span>
      <button type="button" onClick={stopViewAs} className="rounded-full bg-amber-900 px-3 py-1 text-[11px] font-semibold text-white hover:opacity-90">
        Exit View as
      </button>
    </div>
  );
}
