"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import NavIcon from "@/components/NavIcon";
import { useVisibleNavGroups } from "@/components/SidebarNav";
import { isNavLinkActive } from "@/lib/navConfig";
import { supabaseClient } from "@/lib/supabaseClient";

interface MobileSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

// Each section of the menu gets one of the client portal's tile colours: a soft tint, a deeper circle, the ink.
export const GROUP_TONE: Record<string, { tint: string; circle: string; ink: string }> = {
  home: { tint: "var(--g-f2f8ea)", circle: "var(--g-e2efcf)", ink: "var(--g-3b6e1f)" },
  crm: { tint: "#EFF2FB", circle: "#DCE4F7", ink: "#2F4AA8" },
  production: { tint: "#F4F0FB", circle: "#E6DCF7", ink: "#5B3FA8" },
  hr: { tint: "#FCF7E6", circle: "#F8EBC0", ink: "#8A5A00" },
  finance: { tint: "#FBF0F3", circle: "#F5D9E1", ink: "#A8324F" },
  settings: { tint: "#FCF4F1", circle: "#F7E1D8", ink: "#B4471F" },
};
export const FALLBACK_TONE = { tint: "#F4F3EF", circle: "#E8E6E0", ink: "#3A3A36" };

/**
 * The phone Menu, as in the client portal: a sheet that slides up from the dock with every page as a coloured
 * tile, grouped by section, and Log out at the bottom. The backdrop fades in; both reverse on close.
 */
export default function MobileSidebar({ isOpen, onClose }: MobileSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { groups } = useVisibleNavGroups();
  const [closing, setClosing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Plays the slide-down before the sheet goes.
  const close = useCallback(() => {
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      onClose();
    }, 200);
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [isOpen, close]);

  // A new page closes the menu straight away.
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  async function signOut() {
    setSigningOut(true);
    await supabaseClient.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] sm:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <div className={`absolute inset-0 bg-[#111111]/40 ${closing ? "cream-backdrop-closing" : "cream-backdrop"}`} onClick={close} aria-hidden />
      <div
        className={`absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-white ${closing ? "cream-sheet-closing" : "cream-sheet"}`}
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
      >
        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-3">
          <span className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-[#E8E6E0]" aria-hidden />
          <p className="pt-3 text-[22px] font-semibold tracking-[-0.03em] text-[#111111]">Menu</p>
          <button
            type="button"
            onClick={close}
            aria-label="Close menu"
            className="mt-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111]"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-2">
          {groups.map((group) => {
            const tone = GROUP_TONE[group.id] ?? FALLBACK_TONE;
            return (
              <section key={group.id} className="mt-4">
                <p className="pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8F8D87]">{group.label}</p>
                <div className="grid grid-cols-4 gap-2">
                  {group.items.map((item) => {
                    const active = isNavLinkActive(item, pathname);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-[5.75rem] flex-col items-center justify-center gap-1.5 rounded-[18px] px-1 py-2.5 text-center transition-transform active:scale-[0.97] ${active ? "ring-2 ring-[#111111]" : ""}`}
                        style={{ backgroundColor: tone.tint }}
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: tone.circle, color: tone.ink }}>
                          <NavIcon name={item.icon} size={18} strokeWidth={2} />
                        </span>
                        <span className="line-clamp-2 text-[11px] font-medium leading-tight text-[#111111] [overflow-wrap:anywhere]">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}

          <button
            type="button"
            onClick={() => void signOut()}
            disabled={signingOut}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-full border border-[#ECEAE4] py-3 text-sm font-medium text-[#B3261E] disabled:opacity-60"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5M21 12H9" />
            </svg>
            {signingOut ? "Logging out..." : "Log out"}
          </button>
        </div>
      </div>
    </div>
  );
}
