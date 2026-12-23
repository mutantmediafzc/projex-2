/** Deal stages (same names as the old Brevo "Mutant Leads" pipeline; the Meta integration reads these names). */
export const DEAL_STAGES = [
  ["discovery", "Discovery"],
  ["for_audit", "For Audit"],
  ["qualified", "Qualified"],
  ["call_booked", "Call Booked / Meeting Set"],
  ["commercial_proposal", "Commercial Proposal"],
  ["proposal_sent", "Proposal Sent"],
  ["sign_off", "Sign Off"],
  ["for_invoicing", "For Invoicing"],
  ["reconnect", "Reconnect"],
  ["won", "Won"],
  ["lost", "Lost"],
] as const;

export type DealStage = (typeof DEAL_STAGES)[number][0];

export const DEAL_STAGE_KEYS = DEAL_STAGES.map(([key]) => key) as DealStage[];

export function dealStageLabel(stage: string | null | undefined) {
  return DEAL_STAGES.find(([key]) => key === stage)?.[1] ?? stage ?? "";
}

/** Reasons a deal is lost (as in Brevo). Junk lead and Unresponsive are not counted as qualified leads for Meta. */
export const LOST_REASONS = [
  "Price was too high",
  "Opted for a competitor",
  "Junk lead",
  "Not interested",
  "Client requirement not met",
  "Unresponsive",
] as const;
