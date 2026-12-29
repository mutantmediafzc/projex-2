import { NextResponse } from "next/server";
import { findPortal } from "@/lib/portal";

/** The portal's web app manifest, so a client can add it to their home screen and open it like an app. */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { company } = await findPortal(token);
  const name = company ? `${company.name} · Cream` : "Cream";
  return NextResponse.json(
    {
      name,
      short_name: company?.name ?? "Cream",
      start_url: `/portal/${token}`,
      scope: `/portal/${token}`,
      display: "standalone",
      background_color: "#F4F3EF",
      theme_color: "#F4F3EF",
      icons: [
        { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
