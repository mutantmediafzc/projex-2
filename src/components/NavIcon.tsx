import type { SVGProps } from "react";

const NAV_ICON_PATHS = {
  home: ["M4 11.5 12 4l8 7.5", "M5 10.5V20h4v-5h6v5h4v-9.5"],
  todo: ["M9 11l3 3 8-8", "M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"],
  calendar: ["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
  directory: ["M4 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", "M12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z", "M8 17a4 4 0 0 1 8 0", "M2 7h2", "M2 12h2", "M2 17h2"],
  people: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  companies: ["M3 21h18", "M5 21V7l7-4 7 4v14", "M9 9h.01", "M15 9h.01", "M9 13h.01", "M15 13h.01", "M10 21v-4h4v4"],
  deals: ["M3 4h18l-7 8.5V19l-4 2v-8.5z"],
  projects: ["M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5", "M21 12H9"],
  boards: ["M3 3h7v9H3z", "M14 3h7v5h-7z", "M14 12h7v9h-7z", "M3 16h7v5H3z"],
  team: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  creatives: ["M12 19l7-7 3 3-7 7-3-3z", "M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z", "M2 2l7.586 7.586", "M11 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"],
  branding: ["M12 2a10 10 0 1 0 0 20c1.1 0 2-.9 2-2v-.5c0-.6.4-1 1-1h1.5a4.5 4.5 0 0 0 4.5-4.5C21 7.4 17 2 12 2z", "M7.5 11.5h.01", "M10.5 7.5h.01", "M15.5 8.5h.01"],
  social: ["M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M8.6 13.5l6.8 4", "M15.4 6.5l-6.8 4"],
  seo: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M21 21l-4.3-4.3", "M8 11l2 2 4-4"],
  email: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M22 6l-10 7L2 6"],
  qa: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "M9 12l2 2 4-4"],
  holiday: ["M12 3v2", "M12 19v2", "M5.6 5.6l1.4 1.4", "M17 17l1.4 1.4", "M3 12h2", "M19 12h2", "M5.6 18.4 7 17", "M17 7l1.4-1.4", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  document: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M8 13h8", "M8 17h5"],
  quote: ["M9 2h6v4H9z", "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2", "M8 12h8", "M8 16h5"],
  invoice: ["M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2-3-2z", "M8 8h8", "M8 12h8", "M8 16h4"],
  expense: ["M3 6h18v12H3z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M6 12h.01", "M18 12h.01"],
  reports: ["M3 3v18h18", "M7 15l4-4 3 3 5-6"],
  revenue: ["M3 21h18", "M6 17v-5", "M11 17V8", "M16 17v-7", "M21 4l-5 3-4-2-5 3"],
  accounts: ["M4 4h16v16H4z", "M9 9a2 2 0 1 0 4 0 2 2 0 0 0-4 0", "M7.5 16a3.5 3.5 0 0 1 7 0", "M16 9h1", "M16 13h1"],
  profile: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"],
  integrations: ["M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7", "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"],
  bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
  users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M19 8v6", "M22 11h-6"],
  equipment: ["M4 5h16a1 1 0 0 1 1 1v10H3V6a1 1 0 0 1 1-1z", "M1 19h22", "M9 16v3", "M15 16v3"],
  webdev: ["M16 18l6-6-6-6", "M8 6l-6 6 6 6", "M14.5 4l-5 16"],
  performance: ["M3 3v18h18", "M18.7 8l-5.1 5.2-2.8-2.7L7 14.3", "M18.7 8h-3.2", "M18.7 8v3.2"],
  claude: ["M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z", "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"],
  chevron: ["M6 9l6 6 6-6"],
} as const;

export type NavIconName = keyof typeof NAV_ICON_PATHS;

type NavIconProps = Omit<SVGProps<SVGSVGElement>, "name"> & {
  name: NavIconName;
  size?: number;
};

/** Small line icon used in the sidebar. Colour comes from `currentColor`. */
export default function NavIcon({ name, size = 16, strokeWidth = 1.75, ...props }: NavIconProps) {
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
      aria-hidden
      {...props}
    >
      {NAV_ICON_PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
