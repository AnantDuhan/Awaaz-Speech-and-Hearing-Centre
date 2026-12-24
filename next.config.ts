import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build the whole site as plain HTML/CSS/JS into the `out` folder, so it can be
  // hosted anywhere (Netlify, Cloudflare Pages, any static host) with no server.
  output: "export",
  images: {
    // Static hosts have no image optimiser. Needed once photos use next/image.
    unoptimized: true,
  },
  // `npm run dev` only: pass the staff area's /api requests to the API on this
  // computer (server/, `npm run dev` there), as Netlify does in production. A
  // static export has no server, so the build leaves this out.
  ...(process.env.NODE_ENV === "development"
    ? {
        rewrites: async () => [
          { source: "/api/:path*", destination: `${process.env.STAFF_API_URL ?? "http://localhost:8787"}/api/:path*` },
        ],
      }
    : {}),
};

export default nextConfig;
