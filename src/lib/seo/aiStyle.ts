/**
 * Google counts AI Mode prompts inside the normal Search results queries, but gives no label for
 * them and no searches at all in its AI report. Long, conversational or question-style searches
 * are the ones that read like prompts, so those are what the AI section lists, with Google's own
 * impressions, clicks and position for each.
 */
const QUESTION_EN = /^(who|whos|what|whats|when|where|why|how|hows|can|could|does|do|did|is|are|was|should|would|will|which|whose|whom)\s/i;
const QUESTION_AR = /^(كيف|ما|ماذا|هل|متى|أين|اين|لماذا|لما|كم|من|أي|اي|ايش|شو|وين)\s/;
const MIN_WORDS = 6;

export function isAiStyleSearch(query: string) {
  const q = query.trim();
  if (!q) return false;
  if (q.split(/\s+/).length >= MIN_WORDS) return true;
  return QUESTION_EN.test(q) || QUESTION_AR.test(q) || q.endsWith("?") || q.endsWith("؟");
}
