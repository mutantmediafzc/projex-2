/** Sign-in and password reset: the same fields and buttons as the rest of Cream's new design. */
// Phones: a plain "Email" label like an app; larger screens: the small spaced capitals of the rest of Cream.
export const authLabel =
  "cream-auth-label block text-[13px] font-semibold text-[#111111] sm:text-[11px] sm:uppercase sm:tracking-[0.14em] sm:text-[#8F8D87]";
export const authInput =
  "block h-14 w-full rounded-2xl border border-[#ECEAE4] bg-[#F7F6F3] px-4 text-[15px] text-[#111111] placeholder:text-[#B8B5AD] transition-colors sm:h-12 sm:rounded-xl focus:border-[color:var(--g-8db33a)] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[color:var(--g-d4f26a)]/40";
export const authPrimary =
  "inline-flex h-14 w-full items-center justify-center rounded-full bg-[#111111] px-4 text-[16px] sm:h-12 sm:text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
export const authError = "rounded-xl bg-[#FDF0EE] px-3.5 py-2.5 text-[13px] text-[#B3261E]";

/** A field with a small icon on its left (mail, lock), as in app sign-in screens. */
export const authIcon = "pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[#8F8D87]";
