import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import PortalShell from "./PortalShell";
import "./portal-theme.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "Cream",
    manifest: `/api/portal/${token}/manifest`,
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, title: "Cream", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = { themeColor: "#FFFFFF" };

/** The client portal: one private link per client for everything Mutant Media does for them. */
export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className={`${geist.variable} portal-theme`}>
      <PortalShell token={token}>{children}</PortalShell>
    </div>
  );
}
