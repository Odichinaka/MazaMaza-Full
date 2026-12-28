import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server (.next/standalone/server.js) for the Docker image that Coolify runs. See Dockerfile.
  output: "standalone",
  // The road data that lib/server/roads reads when the first route is asked for.
  outputFileTracingIncludes: { "/api/route": ["./data/roads/*.bin"] },
  // `npm run dev:cloud` / `dev:test` build into their own folders, so they can run beside a plain `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // The app screens load demo data in the browser for now, so only validate
    // instant navigation where a segment opts in with `export const instant`.
    // Switch back to "warning" once pages read real data on the server.
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
