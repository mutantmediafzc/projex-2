import type { SVGProps } from "react";
import { BRAND_ICON_PATHS, type BrandIconName } from "@/lib/brandIcons";

type BrandIconProps = Omit<SVGProps<SVGSVGElement>, "name"> & {
  name: BrandIconName;
  /** Rendered size in px. Defaults to the 24 px design grid. */
  size?: number;
  /** Accessible label. When omitted the icon is treated as decorative. */
  title?: string;
};

/**
 * Mutant CRM line icon. Line only, never filled: colour comes from
 * `currentColor`, so set it with a text colour class (olive on cream,
 * cream on brown).
 */
export default function BrandIcon({
  name,
  size = 24,
  title,
  strokeWidth = 1.75,
  ...props
}: BrandIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {BRAND_ICON_PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
