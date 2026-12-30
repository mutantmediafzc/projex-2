"use client";

import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { usePathname, useRouter } from "next/navigation";
import { useAccess } from "@/components/access/useAccess";
import { useEffect } from "react";

interface RequireAdminProps {
  children: React.ReactNode;
  allowExpenseRole?: boolean;
}

export default function RequireAdmin({ children, allowExpenseRole = false }: RequireAdminProps) {
  const { role, loading: roleLoading } = useUserRole();
  const access = useAccess();
  const pathname = usePathname();
  const router = useRouter();
  // A sidebar page follows User Management > Access; anything else stays Admins only.
  const byAccess = access.loading ? null : access.canOpenPath(pathname);
  const loading = roleLoading || access.loading;
  const isAllowed = byAccess ?? (role === "admin" || (allowExpenseRole && role === "expense"));

  useEffect(() => {
    if (!loading && !isAllowed) {
      router.push("/dashboard");
    }
  }, [loading, isAllowed, router]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
          <svg className="h-8 w-8 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 9v4M12 17h.01" />
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          </svg>
        </div>
        <h2 className="text-xl font-bold text-slate-900">Access Denied</h2>
        <p className="text-sm text-slate-500">You don&apos;t have permission to access this page.</p>
        <button
          onClick={() => router.push("/dashboard")}
          className="mt-2 rounded-xl bg-indigo-500 px-6 py-2.5 text-sm font-medium text-white hover:bg-indigo-600 transition-colors"
        >
          Go to Dashboard
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
