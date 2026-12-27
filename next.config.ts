import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  serverExternalPackages: ["openai"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "rfwhtalljicdfwafcrto.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "xzrqndztwcpdqaimsmam.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      // Creatives picked from Dropbox, shown as small previews on the calendars
      { protocol: "https", hostname: "www.dropbox.com", pathname: "/scl/**" },
      { protocol: "https", hostname: "www.dropbox.com", pathname: "/s/**" },
      { protocol: "https", hostname: "**.dropboxusercontent.com" },
    ],
  },
  // People who open Cream at the Vercel address are sent to www.creamcrm.io, the domain Dropbox, Meta,
  // LinkedIn and TikTok are set up for (the Dropbox picker says "App is misconfigured" anywhere else).
  // API routes are left alone so scheduled jobs and webhooks that call the Vercel address keep working.
  async redirects() {
    return [
      {
        source: "/:path((?!api/).*)",
        has: [{ type: "host", value: "crm-projex.vercel.app" }],
        destination: "https://www.creamcrm.io/:path",
        permanent: false,
      },
    ];
  },
  webpack: (config) => {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      "@supabase/storage-js": "@supabase/storage-js/dist/main/index.js",
    };
    return config;
  },
};

export default nextConfig;
