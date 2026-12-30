"use client";

import PageSkeleton from "@/components/PageSkeleton";

import { ReactNode, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";

export default function RequireAuth({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [checking, setChecking] = useState(true);

  // Public routes that don't require authentication
  const publicRoutes = ["/login", "/roca", "/strategy", "/reports", "/elitestory", "/public", "/project-completion", "/forms/design-request", "/social-media/view", "/seo/view", "/email-whatsapp/view", "/portal", "/sign", "/timeline", "/privacy", "/terms"];
  const isPublicRoute = publicRoutes.some(route => pathname === route || pathname.startsWith(route + "/"));

  useEffect(() => {
    if (isPublicRoute) {
      setChecking(false);
      return;
    }

    let isMounted = true;

    supabaseClient.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      if (!data.session) {
        router.replace("/login");
      } else {
        setChecking(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [pathname, router, isPublicRoute]);

  if (isPublicRoute) {
    return <>{children}</>;
  }

  if (checking) {
    return (
      <div className="px-3 pt-3 sm:px-4 sm:pt-20 md:px-6 lg:px-8">
        <PageSkeleton />
      </div>
    );
  }

  return <>{children}</>;
}
