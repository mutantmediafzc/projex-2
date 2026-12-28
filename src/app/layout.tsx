import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif, DM_Mono } from "next/font/google";
import Image from "next/image";
import "./globals.css";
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
import { MobileSidebarProvider, MobileMenuButton } from "@/components/MobileSidebarContext";
import SidebarNav from "@/components/SidebarNav";

// Brand fonts: Instrument Serif for headlines, Inter for body, DM Mono for
// labels and buttons. Fallbacks follow the brand guide (Georgia / Arial).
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
    <html lang="en">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('theme');
                  if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches && localStorage.getItem('theme') === 'system')) {
                    document.documentElement.classList.add('dark');
                  }
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body
        className={`${inter.variable} ${instrumentSerif.variable} ${dmMono.variable} antialiased`}
      >
        <div className="min-h-screen bg-brand-cream safe-area-padding">
          <MessagesUnreadProvider>
          <TasksNotificationsProvider>
          <MobileSidebarProvider>
          <ShellFrame>
          <div className="flex min-h-screen flex-1 overflow-hidden">
            <input
              id="sidebar-toggle"
              type="checkbox"
              className="peer sr-only"
            />
            <ShellSidebar>
              <aside className="hidden w-56 bg-white px-2.5 py-3 transition-all duration-200 ease-out sm:flex sm:flex-col peer-checked:sm:w-14 peer-checked:sm:px-1.5 app-shell-sidebar relative overflow-hidden shrink-0">
              <div className="cream-sidebar-top relative mb-3 flex h-10 items-center justify-between gap-2 px-1.5">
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
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-brand-olive-tint/70 text-brand-brown transition-colors hover:bg-brand-olive-tint"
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
            <main className="flex-1 min-w-0 bg-brand-cream">
              <RequireAuth>
                <div className="flex h-full flex-col">
                  <ShellHeader>
                    <header className="relative z-[9999] flex items-center justify-between gap-2 sm:gap-4 border-b border-brand-hairline bg-brand-cream/90 px-3 py-2.5 sm:px-4 sm:py-3 md:px-6 lg:px-8 app-shell-header">
                      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                        {/* Mobile menu button */}
                        <MobileMenuButton />
                      </div>
                      <div className="hidden flex-1 justify-center md:flex">
                        <div className="w-full max-w-xl">
                          <HeaderSearch />
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 sm:gap-2 text-slate-500 shrink-0">
                        <HeaderNotificationsButton />
                        <HeaderUser />
                        <ProfilePrompt />
                      </div>
                    </header>
                  </ShellHeader>
                  <ViewAsBanner />
                  <div className="relative z-0 flex-1 px-3 py-3 sm:px-4 sm:py-4 md:px-6 lg:px-8">
                    <AccessGate>{children}</AccessGate>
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
