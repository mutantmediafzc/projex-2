/** Company fields the client can see and change from their portal (the same record the team uses in Cream). */
export const COMPANY_FIELDS = [
  "name",
  "legal_name",
  "trn",
  "website",
  "email",
  "phone",
  "industry",
  "size",
  "street_address",
  "town",
  "postal_code",
  "country",
  "social_linkedin",
  "social_instagram",
  "social_facebook",
  "social_tiktok",
  "social_youtube",
  "social_twitter",
] as const;
export const PERSON_FIELDS = ["first_name", "last_name", "job_title", "email", "phone", "mobile", "country"] as const;
/** Changing these also changes what the company's people show in Brevo. */
export const SHARED_WITH_PEOPLE = ["name", "industry", "country"];

export type PortalCompanyProfile = Record<(typeof COMPANY_FIELDS)[number], string | null> & { id: string; logo_url: string | null };
export type PortalPersonProfile = Record<(typeof PERSON_FIELDS)[number], string | null> & { id: string; is_primary: boolean; avatar_url: string | null };

