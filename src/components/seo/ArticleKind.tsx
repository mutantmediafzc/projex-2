import { contentTypeLabel, contentTypePill, platformLabels } from "@/lib/seoArticles";

/** Content type as a coloured pill, then the platforms: [On-page] Website, LinkedIn. */
export default function ArticleKind({
  contentType,
  platforms,
  short = false,
  size = "md",
}: {
  contentType: string | null | undefined;
  platforms?: string[] | null;
  short?: boolean;
  size?: "sm" | "md";
}) {
  const names = platformLabels(platforms, short).join(", ");
  const pill = size === "sm" ? "px-1 py-px text-[8px]" : "px-2 py-0.5 text-[11px]";
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className={`shrink-0 rounded-md font-semibold ring-1 ring-inset ${pill} ${contentTypePill(contentType)}`}>
        {contentTypeLabel(contentType)}
      </span>
      {names && <span className={`truncate text-slate-500 ${size === "sm" ? "text-[9px]" : "text-xs font-medium"}`}>{names}</span>}
    </span>
  );
}
