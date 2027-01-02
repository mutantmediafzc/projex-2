import type { Metadata, Viewport } from "next";
import PageEnter from "@/components/PageEnter";
import MobileDock from "@/components/MobileDock";
import MobileTopBar from "@/components/MobileTopBar";
import ScrollTopOnNavigate from "@/components/ScrollTopOnNavigate";
import CreamSplash, { NO_AUTOFOCUS_SCRIPT, SPLASH_BOOT_SCRIPT } from "@/components/CreamSplash";
import { Geist, Inter, Instrument_Serif, DM_Mono } from "next/font/google";
import Image from "next/image";
import "./globals.css";
import AppearanceSync from "@/components/AppearanceSync";
import { APPEARANCE_BOOT_SCRIPT } from "@/lib/appearance";
import RequireAuth from "@/components/RequireAuth";
import AccessGate from "@/components/access/AccessGate";
import { ShellSidebar, ShellHeader, ShellFrame } from "@/components/ShellVisibility";
import HeaderUser from "@/components/HeaderUser";
import ViewAsBanner from "@/components/ViewAsBanner";
import HeaderNotificationsButton from "@/components/HeaderNotificationsButton";
import HeaderSearch from "@/components/HeaderSearch";
import { MessagesUnreadProvider } from "@/components/MessagesUnreadContext";
import { TasksNotificationsProvider } from "@/components/TasksNotificationsContext";
import TeamChat from "@/components/chat/TeamChat";
import ProfilePrompt from "@/components/ProfilePrompt";
import { MobileSidebarProvider } from "@/components/MobileSidebarContext";
import SidebarNav from "@/components/SidebarNav";

// Brand fonts: Instrument Serif for headlines, Inter for body, DM Mono for
// labels and buttons. Fallbacks follow the brand guide (Georgia / Arial).
// Geist is the main typeface (the client portal design); the others stay loaded for anything that names them.
const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Cream",
  description: "Cream by Mutant Media: CRM, production, HR and finance in one place",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Cream",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#F4EEE3",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SPLASH_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: NO_AUTOFOCUS_SCRIPT }} />
      </head>
      <body
        className={`${geist.variable} ${inter.variable} ${instrumentSerif.variable} ${dmMono.variable} antialiased`}
      >
        <CreamSplash />
        <AppearanceSync />
        <div className="cream-canvas min-h-screen safe-area-padding">
          <MessagesUnreadProvider>
          <TasksNotificationsProvider>
          <MobileSidebarProvider>
          <ShellFrame>
          <div className="flex min-h-screen flex-1 overflow-x-clip">
            <input
              id="sidebar-toggle"
              type="checkbox"
              className="peer sr-only"
            />
            <ShellSidebar>
              <aside className="hidden w-[17rem] bg-white px-3 pb-3 pt-5 transition-[width,padding] duration-200 ease-out sm:sticky sm:top-4 sm:my-4 sm:ml-4 sm:flex sm:h-[calc(100dvh-2rem)] sm:flex-col sm:self-start sm:rounded-[28px] peer-checked:sm:w-16 peer-checked:sm:px-1.5 app-shell-sidebar overflow-hidden shrink-0">
              <div className="cream-sidebar-top relative mb-3 flex h-10 items-center justify-between gap-2 px-3">
                <Image
                  src="/logos/cream-logo.png"
                  alt="Cream logo"
                  width={1200}
                  height={255}
                  className="cream-sidebar-logo h-6 w-auto"
                />
                <label
                  htmlFor="sidebar-toggle"
                  title="Collapse or expand the menu"
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#F4F3EF] text-[#111111] transition-colors hover:bg-[#ECEAE4]"
                >
                  <span className="sr-only">Toggle sidebar</span>
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect x="3" y="4" width="18" height="16" rx="2.5" />
                    <path d="M9 4v16" />
                  </svg>
                </label>
              </div>
              <SidebarNav />
            </aside>
            </ShellSidebar>
            <main className="flex-1 min-w-0">
              <RequireAuth>
                <div className="flex h-full flex-col">
                  <ShellHeader>
                    {/* Sticky like the portal's top bar: the strip above it is the page background, so content
                        scrolling up disappears behind it instead of showing in the gap. */}
                    <div className="relative z-40 sm:sticky sm:top-0 sm:px-4 sm:pt-4 cream-canvas-fixed">
                    {/* Phones use the floating pills (MobileTopBar) instead. */}
                    <header className="hidden items-center justify-between gap-2 px-4 pt-3 sm:flex sm:gap-4 sm:rounded-[22px] sm:border sm:border-brand-hairline sm:bg-white/80 sm:px-5 sm:py-3 app-shell-header">
                      <div className="hidden flex-1 justify-center md:flex">
                        <div className="w-full max-w-xl">
                          <HeaderSearch />
                        </div>
                      </div>
                      <div className="ml-auto flex items-center gap-1.5 sm:gap-2 text-slate-500 shrink-0">
                        <HeaderNotificationsButton />
                        <HeaderUser />
                      </div>
                    </header>
                    <ProfilePrompt />
                    </div>
                  </ShellHeader>
                  <ShellHeader>
                    <ScrollTopOnNavigate />
                    <MobileTopBar />
                    <MobileDock />
                    {/* Phones: room for the floating top pills. */}
                    <div className="sm:hidden" style={{ height: "calc(max(0.75rem, env(safe-area-inset-top)) + 3rem)" }} aria-hidden />
                  </ShellHeader>
                  <ViewAsBanner />
                  <div className="relative flex-1 px-4 pb-28 pt-3 sm:py-4 md:px-6 lg:px-8">
                    <AccessGate>
                      <PageEnter>{children}</PageEnter>
                    </AccessGate>
                  </div>
                </div>
              </RequireAuth>
            </main>
          </div>
          </ShellFrame>
          </MobileSidebarProvider>
          <TeamChat />
          </TasksNotificationsProvider>
          </MessagesUnreadProvider>
        </div>
      </body>
    </html>
  );
}
