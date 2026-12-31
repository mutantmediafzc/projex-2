"use client";

import { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { isHeadlessRoute } from "@/lib/appearance";

// Routes that hide the app shell (sidebar, header): the pages clients and the public see.
export function ShellSidebar({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isHeadlessRoute(pathname)) {
    return null;
  }
  return <>{children}</>;
}

export function ShellHeader({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isHeadlessRoute(pathname)) {
    return null;
  }
  return <>{children}</>;
}

export function ShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (pathname === "/login") {
    return (
      <div className="flex min-h-screen w-full items-center justify-center px-4 py-10">
        {children}
      </div>
    );
  }

  // For /roca and other headless routes, render without app shell wrapper
  if (isHeadlessRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen w-full overflow-x-clip">
      {children}
    </div>
  );
}
