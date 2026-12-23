/**
 * What a social media post needs before it can be saved in each stage.
 *
 * Every stage: Date, Content type, Post type, Platforms, Subject.
 * Designing/Editing onwards: a post that needs a shoot has the shoot completed.
 * Copywriting onwards: the caption.
 * Live: only from Scheduled.
 */
export type StageKey = "production" | "creatives_approval" | "creative_approval" | "captions" | "final_approval" | "for_publishing" | "published";

export const STAGE_ORDER: StageKey[] = ["production", "creatives_approval", "creative_approval", "captions", "final_approval", "for_publishing", "published"];

export const STAGE_LABELS: Record<StageKey, string> = {
  production: "Shoot",
  creatives_approval: "Designing/Editing",
  creative_approval: "Creative Approval",
  captions: "Copywriting",
  final_approval: "Client Approval",
  for_publishing: "Scheduled",
  published: "Live",
};

export type StagePostFields = {
  scheduled_date: string | null | undefined;
  content_type: string | null | undefined;
  post_type: string | null | undefined;
  platforms: string[] | null | undefined;
  subject: string | null | undefined;
  caption: string | null | undefined;
  requires_shoot: boolean | null | undefined;
  shoot_status: string | null | undefined;
};

const SHOOT_CONTENT_TYPES = ["Reel (9:16)", "Long-Form Video (16:9)"];

/** A post with no answer yet needs a shoot when it is a Reel or long-form video. */
export function postNeedsShoot(post: Pick<StagePostFields, "requires_shoot" | "content_type">) {
  return post.requires_shoot ?? SHOOT_CONTENT_TYPES.includes(post.content_type ?? "");
}

/** The missing items that stop a post from being saved in `stage`. `from` is the stage it is saved in now. */
export function stageProblems(post: StagePostFields, stage: StageKey, from?: StageKey | null): string[] {
  const problems: string[] = [];
  if (!post.scheduled_date) problems.push("Date is required");
  if (!post.content_type) problems.push("Content Type is required");
  if (!post.post_type) problems.push("Post Type is required");
  if (!post.platforms || post.platforms.length === 0) problems.push("At least one platform is required");
  if (!post.subject?.trim()) problems.push("Subject is required");

  const index = STAGE_ORDER.indexOf(stage);
  if (index >= STAGE_ORDER.indexOf("creatives_approval") && postNeedsShoot(post) && post.shoot_status !== "completed") {
    problems.push("Mark the shoot completed in the Production tab");
  }
  if (index >= STAGE_ORDER.indexOf("captions") && !post.caption?.trim()) problems.push("Caption is required");
  if (stage === "published" && from && from !== "for_publishing" && from !== "published") problems.push("A post can only go Live from Scheduled");
  return problems;
}
