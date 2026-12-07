import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif, DM_Mono } from "next/font/google";
import Link from "next/link";
import Image from "next/image";
import "./globals.css";
import RequireAuth from "@/components/RequireAuth";
import { ShellSidebar, ShellHeader, ShellFrame } from "@/components/ShellVisibility";
import HeaderUser from "@/components/HeaderUser";
import HeaderMessagesButton from "@/components/HeaderMessagesButton";
import HeaderNotificationsButton from "@/components/HeaderNotificationsButton";
import HeaderSearch from "@/components/HeaderSearch";
import { MessagesUnreadProvider } from "@/components/MessagesUnreadContext";
import { TasksNotificationsProvider } from "@/components/TasksNotificationsContext";
import SupportChat from "@/components/SupportChat";
import { MobileSidebarProvider, MobileMenuButton } from "@/components/MobileSidebarContext";
import StatusPromptModal from "@/components/StatusPromptModal";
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
  title: "Projex by Mutant",
  description: "Project management and collaboration platform",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Projex",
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
        <div className="min-h-screen bg-brand-cream py-2 sm:py-4 md:py-6 safe-area-padding">
          <MessagesUnreadProvider>
          <TasksNotificationsProvider>
          <MobileSidebarProvider>
          <ShellFrame>
          <div className="flex min-h-[80vh] flex-1 overflow-hidden">
            <input
              id="sidebar-toggle"
              type="checkbox"
              className="peer sr-only"
            />
            <ShellSidebar>
              <aside className="hidden w-60 bg-white px-3 py-4 transition-all duration-200 ease-out sm:flex sm:flex-col peer-checked:sm:w-0 peer-checked:sm:px-0 peer-checked:sm:opacity-0 peer-checked:sm:pointer-events-none app-shell-sidebar relative overflow-hidden shrink-0">
              <div className="relative mb-5 flex justify-center px-2">
                <Image
                  src="/logos/cream-logo.png"
                  alt="Cream logo"
                  width={120}
                  height={28}
                  className="h-8 w-auto"
                />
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
                        {/* Desktop sidebar toggle */}
                        <label
                          htmlFor="sidebar-toggle"
                          className="hidden sm:inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-500 shadow-sm hover:bg-slate-50 transition-all"
                        >
                          <span className="sr-only">Toggle sidebar</span>
                          <svg
                            className="h-4 w-4"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M4 6h16M4 12h10M4 18h16" />
                          </svg>
                        </label>
                        <div className="flex items-center gap-3">
                          <Link
                            href="/"
                            aria-label="Go to dashboard"
                            className="inline-flex items-center"
                          >
                            <Image
                              src="/brand/logos/mutant-wordmark-brown.png"
                              alt="Mutant"
                              width={1998}
                              height={398}
                              priority
                              className="h-5 sm:h-6 w-auto"
                            />
                          </Link>
                        </div>
                      </div>
                      <div className="hidden flex-1 justify-center md:flex">
                        <div className="w-full max-w-xl">
                          <HeaderSearch />
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 sm:gap-2 text-slate-500 shrink-0">
                        <HeaderNotificationsButton />
                        <HeaderMessagesButton />
                        <HeaderUser />
                      </div>
                    </header>
                  </ShellHeader>
                  <div className="relative z-0 flex-1 px-3 py-3 sm:px-4 sm:py-4 md:px-6 lg:px-8">
                    {children}
                  </div>
                </div>
              </RequireAuth>
            </main>
          </div>
          </ShellFrame>
          </MobileSidebarProvider>
          <SupportChat />
          <StatusPromptModal />
          </TasksNotificationsProvider>
          </MessagesUnreadProvider>
        </div>
      </body>
    </html>
  );
}
