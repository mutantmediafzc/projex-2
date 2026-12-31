"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import NavIcon from "@/components/NavIcon";
import { useVisibleNavGroups } from "@/components/SidebarNav";
import { useMobileSidebar } from "@/components/MobileSidebarContext";
import { isNavLinkActive, type NavLink } from "@/lib/navConfig";
import { useScrollingDown } from "@/lib/useScrollingDown";

// The phone tab bar, as in the client portal: the four pages people open most (that this user can see),
// then Menu, which opens the full navigation.
const PREFERRED = ["/dashboard", "/tasks", "/projects", "/lms", "/social-media", "/seo", "/companies"];

export default function MobileDock() {
  const pathname = usePathname();
  const { groups } = useVisibleNavGroups();
  const { open } = useMobileSidebar();
  const all = groups.flatMap((g) => g.items);
  const items = PREFERRED.map((href) => all.find((i) => i.href === href)).filter((i): i is NavLink => Boolean(i)).slice(0, 4);
  const anyActive = items.some((i) => isNavLinkActive(i, pathname));
  // As in the portal: the dock sits at 90% and shrinks another 10% while scrolling down.
  const small = useScrollingDown();

  return (
    <nav
      className={`fixed inset-x-4 z-[80] flex origin-bottom items-center justify-between rounded-full bg-white p-2 shadow-[0_8px_28px_rgba(17,17,17,0.14)] transition-transform duration-300 ease-out motion-reduce:transition-none print:hidden sm:hidden ${small ? "scale-[0.81]" : "scale-[0.9]"}`}
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
      aria-label="Quick navigation"
    >
      {items.map((item) => {
        const active = isNavLinkActive(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-label={item.label}
            aria-current={active ? "page" : undefined}
            className={active ? "flex h-12 items-center justify-center rounded-full bg-[#111111] px-6 text-white" : "flex h-11 w-12 items-center justify-center text-[#6B6A65]"}
          >
            <NavIcon name={item.icon} size={22} />
          </Link>
        );
      })}
      <button
        type="button"
        onClick={open}
        aria-label="Menu"
        className={!anyActive ? "flex h-12 items-center justify-center rounded-full bg-[#111111] px-6 text-white" : "flex h-11 w-12 items-center justify-center text-[#6B6A65]"}
      >
        <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="4" y="4" width="6" height="6" rx="1.5" />
          <rect x="14" y="4" width="6" height="6" rx="1.5" />
          <rect x="4" y="14" width="6" height="6" rx="1.5" />
          <rect x="14" y="14" width="6" height="6" rx="1.5" />
        </svg>
      </button>
    </nav>
  );
}
