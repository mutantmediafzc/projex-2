"use client";

import { usePathname, useRouter } from "next/navigation";
import { useAccess } from "@/components/access/useAccess";

/** Blocks a sidebar page the signed-in person's role can't open (User Management > Access). */
export default function AccessGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { canOpenPath, loading } = useAccess();
  const allowed = canOpenPath(pathname);
  // Pages outside the sidebar, and the first moment while access loads, are left to their own checks.
  if (loading || allowed !== false) return <>{children}</>;
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <h2 className="text-xl font-semibold text-slate-900">No access to this page</h2>
      <p className="max-w-sm text-sm text-slate-500">Your role can&apos;t open it. An Owner or Super Admin can change this in User Management &gt; Access.</p>
      <button type="button" onClick={() => router.push("/dashboard")} className="mt-2 rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90">
        Go to Dashboard
      </button>
    </div>
  );
}
