/* Notification settings: which notifications are on and who gets them (Settings > Notification settings, Super Admins only).
   Stored in public.notification_settings, one row per notification key. A missing row means "use the default below". */

export type RecipientOption = { key: string; label: string; help?: string };

export type NotificationSetting = {
  enabled: boolean;
  /** Team roles on the client's calendar (social_projects *_ids columns). */
  roles: string[];
  /** Built-in recipients, e.g. the person who asked, the leave approvers. */
  audiences: string[];
  /** Specific staff, by users.id. */
  user_ids: string[];
};

export type NotificationDefinition = {
  key: string;
  group: string;
  label: string;
  description: string;
  roleOptions?: RecipientOption[];
  audienceOptions?: RecipientOption[];
  /** Specific people can be added. */
  people: boolean;
  defaults: Omit<NotificationSetting, "user_ids">;
  /** Default specific people, matched by full name when there is no saved setting yet. */
  defaultPeopleNames?: string[];
  note?: string;
};

const SOCIAL_ROLES: RecipientOption[] = [
  { key: "account_manager_ids", label: "Account Management" },
  { key: "content_approver_ids", label: "Content Approval" },
  { key: "creative_team_lead_ids", label: "Creative Team Lead" },
  { key: "creative_ids", label: "Creative" },
  { key: "content_creator_ids", label: "Content Creation" },
  { key: "videographer_ids", label: "Photography/Videography" },
  { key: "social_media_specialist_ids", label: "Social Media", help: "Except Long-form videos and Ad Creatives" },
  { key: "performance_marketer_ids", label: "Performance Marketing", help: "Long-form videos and Ad Creatives only" },
];

const SEO_ROLES: RecipientOption[] = [
  { key: "project_manager_ids", label: "Project Management" },
  { key: "website_blogs_specialist_ids", label: "Technical SEO & GEO" },
  { key: "content_creator_ids", label: "SEO Content Writing" },
  { key: "account_manager_ids", label: "Account Management" },
  { key: "content_approver_ids", label: "Content Approval" },
];

const SEO_NOTE = "Roles come from each active SEO & GEO client's team in Team Management. Sent once, on the 1st, for each client still missing the tick in Technical Checks > Monthly.";

const SOCIAL_NOTE = "Roles come from each client's team in Team Management. The person who moved the post is never notified.";

export const NOTIFICATION_DEFINITIONS: NotificationDefinition[] = [
  {
    key: "social.production",
    group: "Social media posts",
    label: "Post moved to Production",
    description: "Only for Reels and Long-form videos (they need a shoot).",
    roleOptions: SOCIAL_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["content_creator_ids", "videographer_ids"], audiences: [] },
    note: SOCIAL_NOTE,
  },
  {
    key: "social.creatives_approval",
    group: "Social media posts",
    label: "Post moved to Designing/Editing",
    description: "The post needs its creative made.",
    roleOptions: SOCIAL_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["creative_ids"], audiences: [] },
  },
  {
    key: "social.creative_approval",
    group: "Social media posts",
    label: "Post moved to Creative Approval",
    description: "The creative is ready to be checked.",
    roleOptions: SOCIAL_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["creative_team_lead_ids", "content_approver_ids"], audiences: [] },
  },
  {
    key: "social.captions",
    group: "Social media posts",
    label: "Post moved to Copywriting",
    description: "The caption needs writing.",
    roleOptions: SOCIAL_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["social_media_specialist_ids", "performance_marketer_ids"], audiences: [] },
  },
  {
    key: "social.final_approval",
    group: "Social media posts",
    label: "Post moved to Client Approval",
    description: "The post is ready for the final sign-off.",
    roleOptions: SOCIAL_ROLES,
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Jeano Pangan"],
  },
  {
    key: "social.for_publishing",
    group: "Social media posts",
    label: "Post moved to Scheduled",
    description: "The post is approved and waiting to go out.",
    roleOptions: SOCIAL_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["social_media_specialist_ids", "performance_marketer_ids"], audiences: [] },
  },
  {
    key: "social.published",
    group: "Social media posts",
    label: "Post made Live",
    description: "The post has been published.",
    roleOptions: SOCIAL_ROLES,
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Jeano Pangan", "Carlo Nickson"],
  },
  {
    key: "client.feedback",
    group: "Client replies",
    label: "Client replied on a shared calendar",
    description: "Approve, changes or a comment on a Social Media, SEO & GEO or Email & WhatsApp share link.",
    audienceOptions: [
      { key: "channel_owner", label: "Channel owner", help: "Social Media, Technical SEO & GEO, or Email & WhatsApp on that client's team" },
      { key: "content_approvers", label: "Content Approval on that client's team" },
    ],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["channel_owner", "content_approvers"] },
  },
  {
    key: "creative.request",
    group: "Creatives",
    label: "Creative requests (Traffic)",
    description: "Traffic: told when a creative request is approved or rejected, and when a project has nobody set to approve one. Approvals go to the project's Content Creation (Performance Marketing) or Creative Team Lead (Branding, Website and App Assets).",
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Raven Peralta"],
  },
  {
    key: "meeting.reminder",
    group: "Calendar",
    label: "Meeting starts in 30 minutes",
    description: "A reminder in the bell 30 minutes before each meeting on the calendar. Cancelled and all-day events are skipped.",
    audienceOptions: [{ key: "attendees", label: "People on the meeting", help: "The calendar owner and the Cream staff invited, except anyone who declined" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["attendees"] },
    note: "Specific people added here get a reminder for every meeting.",
  },
  {
    key: "leave.request",
    group: "Holiday Tracker",
    label: "New leave request",
    description: "Someone filed a leave.",
    audienceOptions: [{ key: "leave_approvers", label: "Line manager", help: "Admins and Super Admins when there is no line manager" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["leave_approvers"] },
  },
  {
    key: "leave.decision",
    group: "Holiday Tracker",
    label: "Leave approved or rejected",
    description: "The decision on a leave request.",
    audienceOptions: [{ key: "requester", label: "The person who asked" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["requester"] },
    defaultPeopleNames: ["Jihan Nurul"],
  },
  {
    key: "document_request.new",
    group: "Document requests",
    label: "New document request",
    description: "Someone asked for a document (salary certificate, NOC and so on).",
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Shenna Esguerra", "Ralf Jovenal"],
  },
  {
    key: "document_request.outcome",
    group: "Document requests",
    label: "Document request approved, ready or denied",
    description: "The outcome of a document request.",
    audienceOptions: [{ key: "requester", label: "The person who asked" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["requester"] },
    defaultPeopleNames: ["Jihan Nurul"],
  },
  {
    key: "equipment.request",
    group: "Technology",
    label: "New equipment request",
    description: "Someone asked for a laptop, mobile or SIM card.",
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Majd Saleh"],
  },
  {
    key: "equipment.decision",
    group: "Technology",
    label: "Equipment request issued or rejected",
    description: "The outcome of an equipment request.",
    audienceOptions: [{ key: "requester", label: "The person who asked" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["requester"] },
  },
  {
    key: "deal.new",
    group: "Deals",
    label: "New deal",
    description: "A deal came in from a campaign form or was created in Cream.",
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Jeano Pangan"],
  },
  {
    key: "deal.won",
    group: "Deals",
    label: "Deal won",
    description: "A deal was moved to Won. The notification has a Create SOW & MOA button that opens the company.",
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Corinne Yeh", "Carlo Nickson"],
  },
  {
    key: "expense.request",
    group: "Expenses",
    label: "New expense request",
    description: "Someone submitted an expense request.",
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Shenna Esguerra"],
  },
  {
    key: "expense.decision",
    group: "Expenses",
    label: "Expense approved, rejected or paid",
    description: "The status of an expense request changed.",
    audienceOptions: [{ key: "requester", label: "The person who asked" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["requester"] },
  },
  {
    key: "quote.created",
    group: "Quotes & invoices",
    label: "New quotation",
    description: "A quotation was created. The notification has a Create invoice button.",
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Shenna Esguerra"],
  },
  {
    key: "invoice.created",
    group: "Quotes & invoices",
    label: "Invoice created",
    description: "An invoice was created, including from a quotation or a payment schedule instalment.",
    audienceOptions: [
      { key: "account_manager", label: "Account manager", help: "From the client's team in Team Management" },
      { key: "quote_creator", label: "Whoever created the quotation", help: "When the invoice came from a quotation" },
    ],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["account_manager", "quote_creator"] },
  },
  {
    key: "invoice.send_reminder",
    group: "Quotes & invoices",
    label: "Reminder to send an invoice",
    description: "The day before an invoice's date, if it has not been sent yet. Sent each morning at 8:00.",
    audienceOptions: [{ key: "account_manager", label: "Account manager", help: "From the client's team in Team Management" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: [] },
    defaultPeopleNames: ["Shenna Esguerra"],
  },
  {
    key: "invoice.due_today",
    group: "Quotes & invoices",
    label: "Invoice due today",
    description: "An unpaid invoice is due today. Sent each morning at 8:00.",
    audienceOptions: [{ key: "account_manager", label: "Account manager", help: "From the client's team in Team Management" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["account_manager"] },
    defaultPeopleNames: ["Shenna Esguerra"],
  },
  {
    key: "document.signed",
    group: "Documents",
    label: "Client signed a document",
    description: "A client signed a SOW, MOA, Completion Agreement or Project Documentation.",
    audienceOptions: [
      { key: "creator", label: "Whoever created the document" },
      { key: "signatory", label: "The Mutant Media signatory" },
    ],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["creator", "signatory"] },
  },
  {
    key: "seo.monthly_report_due",
    group: "SEO & GEO",
    label: "Monthly SEO & GEO report not yet sent",
    description: "On the 4th of each month, once Google's figures have settled, if \"Monthly SEO & GEO report sent to the client\" was not ticked for the month just ended.",
    roleOptions: SEO_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["website_blogs_specialist_ids"], audiences: [] },
    note: SEO_NOTE,
  },
  {
    key: "seo.content_plan_due",
    group: "SEO & GEO",
    label: "Next month's content plan not yet agreed",
    description: "On the 1st of each month, if \"Next month's content plan and priorities agreed\" was not ticked for the month just ended.",
    roleOptions: SEO_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["content_creator_ids"], audiences: [] },
    note: SEO_NOTE,
  },
  {
    key: "seo.press_release_due",
    group: "SEO & GEO",
    label: "Press release due to publish today",
    description: "At 8:00 Dubai time on the day a press release is scheduled to publish, if it is not marked Live yet.",
    roleOptions: SEO_ROLES,
    audienceOptions: [{ key: "author", label: "The press release's author" }],
    people: true,
    defaults: { enabled: true, roles: ["content_creator_ids"], audiences: ["author"] },
    note: "Roles come from each SEO & GEO client's team in Team Management.",
  },
  {
    key: "seo.article_not_live",
    group: "SEO & GEO",
    label: "Scheduled article isn't live on the website",
    description: "At 8:00 Dubai time, for clients whose website is connected to Cream: an article due today or earlier that the website hasn't published, with the reason.",
    roleOptions: SEO_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["website_blogs_specialist_ids", "project_manager_ids"], audiences: [] },
    note: "Roles come from each SEO & GEO client's team in Team Management.",
  },
  {
    key: "seo.distribution_due",
    group: "SEO & GEO",
    label: "Article live: share it on LinkedIn, GBP and press",
    description: "When Cream confirms an article is live on a connected website: what is left to post by hand (LinkedIn Article, Google Business Profile, EIN Presswire), with the link.",
    roleOptions: SEO_ROLES,
    people: true,
    defaults: { enabled: true, roles: ["content_creator_ids"], audiences: [] },
    note: "Only the platforms ticked on the article are listed.",
  },
  {
    key: "social.report_published",
    group: "Social media reports",
    label: "Monthly social media report published",
    description: "A client's monthly social media report was published to the client.",
    roleOptions: SOCIAL_ROLES,
    audienceOptions: [{ key: "generator", label: "Whoever published the report" }],
    people: true,
    defaults: { enabled: true, roles: ["account_manager_ids", "social_media_specialist_ids"], audiences: [] },
    note: "Roles come from the client's team in Team Management.",
  },
  {
    key: "seo.report_generated",
    group: "SEO & GEO",
    label: "Monthly SEO & GEO report generated",
    description: "A client's monthly report finished generating (data pulled and summary written), ready to review and send.",
    roleOptions: SEO_ROLES,
    audienceOptions: [{ key: "generator", label: "Whoever generated the report" }],
    people: true,
    defaults: { enabled: true, roles: ["project_manager_ids", "account_manager_ids"], audiences: [] },
    note: "Roles come from the client's team in Team Management.",
  },
  {
    key: "brand_briefing.submitted",
    group: "Branding",
    label: "Brand briefing form submitted",
    description: "A client filled in the brand briefing form.",
    audienceOptions: [{ key: "link_owner", label: "The teammate whose link the client used" }],
    people: true,
    defaults: { enabled: true, roles: [], audiences: ["link_owner"] },
  },
];

export function notificationDefinition(key: string) {
  return NOTIFICATION_DEFINITIONS.find((definition) => definition.key === key);
}
