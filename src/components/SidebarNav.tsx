"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/access/useAccess";
import { supabaseClient } from "@/lib/supabaseClient";
import { isQaAdminEmail } from "@/lib/qaTracking";
import { NAV_GROUPS, isNavLinkActive, type NavGroup } from "@/lib/navConfig";
import NavIcon from "@/components/NavIcon";

const COLLAPSED_STORAGE_KEY = "cream-nav-collapsed-groups";

function readCollapsedGroups(): string[] {
  try {
    const raw = window.localStorage.getItem(COLLAPSED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function writeCollapsedGroups(ids: string[]) {
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage can be unavailable (private mode); collapsing still works for this visit.
  }
}

/** Groups and links the signed-in user is allowed to see. */
export function useVisibleNavGroups() {
  // Which pages each role can open: User Management > Access.
  const { canOpen, hasExpenseAccess, loading } = useAccess();
  const [isQaAdmin, setIsQaAdmin] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabaseClient.auth.getUser().then(({ data }) => {
      if (mounted) setIsQaAdmin(isQaAdminEmail(data.user?.email));
    });
    return () => {
      mounted = false;
    };
  }, []);

  const groups: NavGroup[] = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (!canOpen(item)) return false;
      if (item.qaAdminOnly && !isQaAdmin) return false;
      if (item.expenseAccessOnly && !hasExpenseAccess) return false;
      return true;
    }),
  })).filter((group) => group.items.length > 0);

  return { groups, loading };
}

type NavListProps = {
  variant?: "desktop" | "mobile";
};

export function NavList({ variant = "desktop" }: NavListProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function logOut() {
    setLoggingOut(true);
    await supabaseClient.auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  const { groups, loading } = useVisibleNavGroups();
  // The list renders a loading skeleton first, so reading storage here cannot cause a hydration mismatch.
  const [collapsed, setCollapsed] = useState<string[]>(() =>
    typeof window === "undefined" ? [] : readCollapsedGroups(),
  );
  const isMobile = variant === "mobile";

  function toggleGroup(id: string) {
    setCollapsed((previous) => {
      const next = previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id];
      writeCollapsedGroups(next);
      return next;
    });
  }

  if (loading) {
    return (
      <nav className="relative mt-1 flex-1 space-y-1 text-sm">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="h-8 rounded-xl bg-[#F4F3EF] animate-pulse" />
        ))}
      </nav>
    );
  }

  return (
    <nav className="cream-nav relative mt-3 flex-1 space-y-4 overflow-y-auto text-sm" aria-label="Main">
      {groups.map((group) => {
        const containsActive = group.items.some((item) => isNavLinkActive(item, pathname));
        const isOpen = containsActive || !collapsed.includes(group.id);

        return (
          <section key={group.id}>
            <button
              type="button"
              onClick={() => toggleGroup(group.id)}
              aria-expanded={isOpen}
              className="cream-nav-group-label flex w-full items-center justify-between rounded-md px-3 pb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#8F8D87] hover:text-[#111111]"
            >
              <span>{group.label}</span>
              <NavIcon
                name="chevron"
                size={12}
                className={`transition-transform ${isOpen ? "" : "-rotate-90"}`}
              />
            </button>
            <div className={`cream-nav-items mt-0.5 space-y-px ${isOpen ? "" : "hidden"}`}>
              {group.items.map((item) => {
                const active = isNavLinkActive(item, pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-current={active ? "page" : undefined}
                    className={`cream-nav-link flex items-center gap-3 rounded-xl px-3 transition-colors ${
                      isMobile ? "py-2.5 text-[14px]" : "py-2 text-[13.5px]"
                    } ${
                      active
                        ? "bg-[#111111] font-medium text-white"
                        : "text-[#3A3A36] hover:bg-[#F4F3EF] hover:text-[#111111]"
                    }`}
                  >
                    <NavIcon
                      name={item.icon}
                      size={isMobile ? 18 : 16}
                      className={`shrink-0 ${active ? "text-[color:var(--g-d4f26a)]" : ""}`}
                    />
                    <span className="cream-nav-text truncate">{item.label}</span>
                  </Link>
                );
              })}
              {group.id === "settings" && (
                <button
                  type="button"
                  onClick={() => void logOut()}
                  disabled={loggingOut}
                  title="Log out"
                  className={`cream-nav-link flex w-full items-center gap-3 rounded-xl px-3 text-[#3A3A36] transition-colors hover:bg-[#F4F3EF] hover:text-[#111111] disabled:opacity-50 ${
                    isMobile ? "py-2.5 text-[14px]" : "py-2 text-[13.5px]"
                  }`}
                >
                  <NavIcon name="logout" size={isMobile ? 18 : 16} className="shrink-0" />
                  <span className="cream-nav-text truncate">{loggingOut ? "Logging out" : "Log out"}</span>
                </button>
              )}
            </div>
          </section>
        );
      })}
    </nav>
  );
}

export default function SidebarNav() {
  return <NavList variant="desktop" />;
}
