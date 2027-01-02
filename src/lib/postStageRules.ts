/**
 * What a social media post needs before it can be saved in each stage.
 *
 * Every stage: Date, Content type, Post type, Platforms, Subject.
 * A shoot can only be marked completed once its assets folder is added.
 * Designing/Editing onwards: a post that needs a shoot has the shoot completed.
 * Creative Approval onwards: the creative, and a cover image for Reels.
 * Copywriting onwards: the caption.
 * Scheduled: only by the client approving on the shared calendar.
 * Live: only from Scheduled, and a boosted post needs its budget.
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
  raw_assets_link: string | null | undefined;
  /** An image, video or carousel slides are attached. */
  has_creative: boolean;
  /** A cover image is set (image_asset_url). Reels need one. */
  has_cover: boolean;
  /** The boost budget across all platforms. */
  boost_budget: number;
};

const SHOOT_CONTENT_TYPES = ["Reel (9:16)", "Reel (9:16) + Story (9:16)", "Long-Form Video (16:9)"];

/** A post with no answer yet needs a shoot when it is a Reel or long-form video. */
export function postNeedsShoot(post: Pick<StagePostFields, "requires_shoot" | "content_type">) {
  return post.requires_shoot ?? SHOOT_CONTENT_TYPES.includes(post.content_type ?? "");
}

/** The missing items that stop a post from being saved in `stage`. `from` is the stage it is saved in now. */
/**
 * `options.approver`: the person moving the post is the Super Admin in the client's Client Approval role, who may
 * approve on the client's behalf, so the approval-only rules for Scheduled and Live don't stop them.
 */
export function stageProblems(post: StagePostFields, stage: StageKey, from?: StageKey | null, options: { approver?: boolean } = {}): string[] {
  const problems: string[] = [];
  if (!post.scheduled_date) problems.push("Date is required");
  if (!post.content_type) problems.push("Content Type is required");
  if (!post.post_type) problems.push("Post Type is required");
  if (!post.platforms || post.platforms.length === 0) problems.push("At least one platform is required");
  if (!post.subject?.trim()) problems.push("Subject is required");

  const index = STAGE_ORDER.indexOf(stage);
  const needsShoot = postNeedsShoot(post);
  if (needsShoot && post.shoot_status === "completed" && !post.raw_assets_link?.trim()) problems.push("Add the assets folder before marking the shoot completed");
  if (index >= STAGE_ORDER.indexOf("creatives_approval") && needsShoot && post.shoot_status !== "completed") {
    problems.push("Mark the shoot completed in the Production tab");
  }
  if (index >= STAGE_ORDER.indexOf("creative_approval") && !post.has_creative) problems.push("Add the creative from Dropbox");
  if (index >= STAGE_ORDER.indexOf("creative_approval") && post.has_creative && (post.content_type ?? "").startsWith("Reel") && !post.has_cover) problems.push("Add the Reel's cover image");
  if (index >= STAGE_ORDER.indexOf("captions") && !post.caption?.trim()) problems.push("Caption is required");
  if (!options.approver && stage === "for_publishing" && from !== "for_publishing" && from !== "published") problems.push("Only an approval moves a post to Scheduled: the client on the shared calendar, or the Super Admin in the Client Approval role on their behalf");
  if (!options.approver && stage === "published" && from !== "for_publishing" && from !== "published") problems.push("A post can only go Live from Scheduled, after the client approves it");
  if (stage === "published" && post.post_type === "boosted" && !(post.boost_budget > 0)) problems.push("Set the boost budget before going Live");
  return problems;
}
