/** Brevo list every person synced from Cream joins ("Mutant - CRM Leads"). */
export const MUTANT_CRM_LIST_ID = 224;

/**
 * Cream company industry → Brevo list in the "Industries" folder. Industries with no Brevo
 * list yet are left out, so those people only join the Mutant CRM list.
 */
export const INDUSTRY_LIST_IDS: Record<string, number> = {
  "Aesthetics & Cosmetic Clinics": 281,
  Agriculture: 182,
  Architecture: 191,
  Automotive: 287,
  Banking: 193,
  "Beauty & Salons": 281,
  "Cafés & Restaurants": 102,
  "Cleaning & Facilities Management": 203,
  Construction: 82,
  Dental: 288,
  Education: 289,
  Engineering: 192,
  "Fashion & Apparel": 183,
  Finance: 193,
  "Fitness & Wellness": 299,
  "Food & Beverage": 103,
  Furniture: 89,
  Healthcare: 106,
  "Holiday Homes & Short Lets": 285,
  Hospitality: 262,
  Hotels: 261,
  "Interior Design & Fit-out": 89,
  "IT Services": 162,
  Jewellery: 186,
  Legal: 284,
  "Logistics & Shipping": 270,
  "Luxury & Lifestyle": 105,
  "Perfumes & Fragrance": 185,
  "Real Estate": 90,
  "Real Estate Development": 90,
  "Recruitment & HR": 174,
  Retail: 166,
  "Software & SaaS": 162,
  "Spa & Massage": 281,
  Sports: 283,
  Technology: 162,
  Telecommunications: 181,
  Trading: 266,
  "Wholesale & Distribution": 266,
};

export function industryListId(industry: string | null | undefined) {
  return industry ? INDUSTRY_LIST_IDS[industry.trim()] ?? null : null;
}
