// Mutant Media CRM theme.
// Source of truth: "Mutant Media - CRM Colours and Icons" (taken from the live
// mutant.ae website and the house document style). Use these exact codes for
// email templates, forms, the chat widget, pipeline labels and tags.

import type { BrandIconName } from "@/lib/brandIcons";

export type BrandColour = {
  name: string;
  hex: string;
  rgb?: string;
  usage: string;
};

export const BRAND_COLOURS = {
  brown: "#2B1D16",
  olive: "#66683F",
  gold: "#C4A46A",
  cream: "#F4EEE3",
  sand: "#EADFCB",
  oliveTint: "#E3DFCC",
  bodyText: "#4A3A30",
  muted: "#8A7D72",
  hairline: "#DCD2C2",
  deepBrown: "#140D09",
  textOnDark: "#D9CDBB",
  terracotta: "#B9805F",
  signalBlue: "#2259EC",
  won: "#2E7D4F",
  lost: "#C0392B",
  white: "#FFFFFF",
} as const;

export const CORE_COLOURS: BrandColour[] = [
  { name: "Mutant Brown", hex: BRAND_COLOURS.brown, rgb: "43 29 22", usage: "Headings, text, dark panels" },
  { name: "Olive", hex: BRAND_COLOURS.olive, rgb: "102 104 63", usage: "Main accent, buttons, links" },
  { name: "Gold", hex: BRAND_COLOURS.gold, rgb: "196 164 106", usage: "Highlights on dark only" },
  { name: "Cream", hex: BRAND_COLOURS.cream, rgb: "244 238 227", usage: "Page background" },
  { name: "Sand", hex: BRAND_COLOURS.sand, rgb: "234 223 203", usage: "Table headers, sections" },
  { name: "Olive Tint", hex: BRAND_COLOURS.oliveTint, rgb: "227 223 204", usage: "Callouts, soft highlights" },
];

export const SUPPORT_COLOURS: BrandColour[] = [
  { name: "Body text", hex: BRAND_COLOURS.bodyText, usage: "Paragraph copy" },
  { name: "Muted", hex: BRAND_COLOURS.muted, usage: "Hints and placeholders only" },
  { name: "Hairline", hex: BRAND_COLOURS.hairline, usage: "Dividers and field borders" },
  { name: "Deep brown", hex: BRAND_COLOURS.deepBrown, usage: "Deepest shade" },
  { name: "Text on dark", hex: BRAND_COLOURS.textOnDark, usage: "Copy on brown panels" },
  { name: "Terracotta", hex: BRAND_COLOURS.terracotta, usage: "Rare. High priority" },
  { name: "Won green", hex: BRAND_COLOURS.won, usage: "Won stage only" },
  { name: "Lost red", hex: BRAND_COLOURS.lost, usage: "Lost stage only" },
  { name: "Signal blue", hex: BRAND_COLOURS.signalBlue, usage: "Rare. System signals" },
  { name: "White", hex: BRAND_COLOURS.white, usage: "Content blocks" },
];

/** Which code goes where (page 2, "Interface and emails"). */
export const INTERFACE_COLOURS: { element: string; code: string }[] = [
  { element: "Email and page background", code: BRAND_COLOURS.cream },
  { element: "Content block", code: BRAND_COLOURS.white },
  { element: "Header and footer bar", code: BRAND_COLOURS.brown },
  { element: "Headings", code: BRAND_COLOURS.brown },
  { element: "Body text", code: BRAND_COLOURS.bodyText },
  { element: "Primary button", code: `${BRAND_COLOURS.olive} / ${BRAND_COLOURS.cream}` },
  { element: "Secondary button", code: `Outline ${BRAND_COLOURS.brown}` },
  { element: "Links", code: BRAND_COLOURS.olive },
  { element: "Chat widget and form button", code: BRAND_COLOURS.olive },
  { element: "Dividers and field borders", code: BRAND_COLOURS.hairline },
  { element: "Placeholder and hint text", code: BRAND_COLOURS.muted },
];

export type PipelineStageKey =
  | "discovery"
  | "for_audit"
  | "reconnect"
  | "qualified"
  | "won"
  | "lost";

export type PipelineStageStyle = {
  key: PipelineStageKey;
  label: string;
  background: string;
  text: string;
  icon: BrandIconName;
};

/** Mutant Leads pipeline stages. Stage icons always sit in their stage colour. */
export const PIPELINE_STAGES: Record<PipelineStageKey, PipelineStageStyle> = {
  discovery: { key: "discovery", label: "Discovery", background: BRAND_COLOURS.sand, text: BRAND_COLOURS.brown, icon: "stage-discovery" },
  for_audit: { key: "for_audit", label: "For Audit", background: BRAND_COLOURS.oliveTint, text: BRAND_COLOURS.brown, icon: "stage-for-audit" },
  reconnect: { key: "reconnect", label: "Reconnect", background: BRAND_COLOURS.gold, text: BRAND_COLOURS.brown, icon: "stage-reconnect" },
  qualified: { key: "qualified", label: "Qualified", background: BRAND_COLOURS.olive, text: BRAND_COLOURS.cream, icon: "stage-qualified" },
  won: { key: "won", label: "Won", background: BRAND_COLOURS.won, text: BRAND_COLOURS.white, icon: "stage-won" },
  lost: { key: "lost", label: "Lost", background: BRAND_COLOURS.lost, text: BRAND_COLOURS.white, icon: "stage-lost" },
};

export type LeadSourceTag = {
  code: string;
  label: string;
  icon: BrandIconName;
};

export const LEAD_SOURCE_TAGS: LeadSourceTag[] = [
  { code: "MM", label: "Campaign", icon: "source-campaign" },
  { code: "WA", label: "WhatsApp", icon: "source-whatsapp" },
  { code: "WEB", label: "Website", icon: "source-website" },
  { code: "EM", label: "Email", icon: "source-email" },
  { code: "REF", label: "Referral", icon: "source-referral" },
  { code: "IG", label: "Instagram", icon: "source-instagram" },
];

export const RECORD_ICONS: { label: string; icon: BrandIconName }[] = [
  { label: "Contacts", icon: "contacts" },
  { label: "Companies", icon: "companies" },
  { label: "Deals", icon: "deals" },
  { label: "Pipeline", icon: "pipeline" },
  { label: "Tasks", icon: "tasks" },
  { label: "Calls", icon: "calls" },
  { label: "Emails", icon: "emails" },
  { label: "Messages", icon: "messages" },
  { label: "Meetings", icon: "meetings" },
  { label: "Notes", icon: "notes" },
  { label: "Proposals", icon: "proposals" },
  { label: "Reports", icon: "reports" },
];

export const BRAND_FONTS = {
  headline: { family: "Instrument Serif", fallback: "Georgia" },
  body: { family: "Inter", fallback: "Arial" },
  label: { family: "DM Mono", fallback: "Arial" },
} as const;

export const BRAND_LOGOS = {
  brown: "/brand/logos/mutant-wordmark-brown.png",
  cream: "/brand/logos/mutant-wordmark-cream.png",
  olive: "/brand/logos/mutant-wordmark-olive.png",
} as const;

export const READABILITY = {
  use: [
    "Cream on olive (5.0:1)",
    "Brown on gold (6.9:1)",
    "Cream on brown (14.1:1)",
    "Body brown on cream (9.4:1)",
  ],
  avoid: [
    "Gold or terracotta text on cream (under 3:1)",
    "Muted #8A7D72 for anything but hints (3.5:1)",
    "White text on terracotta",
  ],
} as const;
