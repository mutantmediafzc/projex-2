import type { NavIconName } from "@/components/NavIcon";

export type NavLink = {
  href: string;
  label: string;
  icon: NavIconName;
  /** Only active on an exact path match (used for section index pages). */
  exact?: boolean;
  adminOnly?: boolean;
  /** Only Super Admins and Owners. */
  superAdminOnly?: boolean;
  /** Only Owners (it shows salaries). */
  ownerOnly?: boolean;
  qaAdminOnly?: boolean;
  /** Also needs the expense_access permission (same rule as the Expenses tab had). */
  expenseAccessOnly?: boolean;
};

export type NavGroup = {
  id: string;
  label: string;
  items: NavLink[];
};

/**
 * Single source of truth for the Cream sidebar (desktop and mobile).
 * Removed on purpose: Design Requests, Motion, Scorecards, Chat with Colton,
 * Dischat, WS Reports, Brand Guidelines and Activity Monitor.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: "home",
    label: "Home",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "home", exact: true },
      { href: "/claude", label: "Claude", icon: "claude" },
      { href: "/tasks", label: "To Do", icon: "todo" },
      { href: "/appointments", label: "Google Calendar", icon: "calendar" },
      { href: "/directory", label: "Directory", icon: "directory" },
    ],
  },
  {
    id: "crm",
    label: "CRM",
    items: [
      { href: "/contacts", label: "People", icon: "people", adminOnly: true },
      { href: "/companies", label: "Companies", icon: "companies", adminOnly: true },
      { href: "/lms", label: "Deals", icon: "deals" },
    ],
  },
  {
    id: "production",
    label: "Production",
    items: [
      { href: "/projects", label: "Projects", icon: "projects" },
      { href: "/team-management", label: "Team Management", icon: "team" },
      { href: "/danote", label: "Boards", icon: "boards" },
      { href: "/creatives", label: "Creatives", icon: "creatives" },
      { href: "/brand-briefing-form", label: "Branding", icon: "branding" },
      { href: "/social-media", label: "Social Media", icon: "social" },
      { href: "/seo", label: "SEO & GEO", icon: "seo" },
      { href: "/email-whatsapp", label: "Email & WhatsApp", icon: "email" },
      { href: "/qa", label: "QA Tracking", icon: "qa", qaAdminOnly: true },
      { href: "/performance-marketing", label: "Performance Marketing", icon: "performance" },
      { href: "/web-app-development", label: "Web & App Development", icon: "webdev" },
    ],
  },
  {
    id: "hr",
    label: "HR Portal",
    items: [
      { href: "/leaves", label: "Holiday Tracker", icon: "holiday" },
      { href: "/request-documents", label: "Document Request", icon: "document" },
      { href: "/equipment", label: "Equipment", icon: "equipment" },
    ],
  },
  {
    id: "finance",
    label: "Finance",
    items: [
      { href: "/financials/quotations", label: "Quotations", icon: "quote", adminOnly: true },
      { href: "/financials/invoices", label: "Invoices", icon: "invoice", adminOnly: true },
      { href: "/financials/expenses", label: "Expenses", icon: "expense" },
      { href: "/financials", label: "Reports", icon: "reports", exact: true, adminOnly: true },
      { href: "/financials/revenue", label: "Revenue Tracker", icon: "revenue", adminOnly: true },
      { href: "/accounts", label: "Accounts", icon: "accounts", adminOnly: true },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      { href: "/profile", label: "Profile", icon: "profile" },
      { href: "/settings", label: "Personal Settings", icon: "settings" },
      { href: "/users", label: "User Management", icon: "users", adminOnly: true },
      { href: "/notification-settings", label: "Notification Settings", icon: "bell", superAdminOnly: true },
      { href: "/integrations", label: "Integrations", icon: "integrations", superAdminOnly: true },
    ],
  },
];

export function isNavLinkActive(link: NavLink, pathname: string) {
  if (link.exact) return pathname === link.href;
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}
