import path from "node:path";
import type { NextConfig } from "next";

// For `next dev` started from another folder. The live server doesn't load this file: it runs beside its own data folder.
process.env.DATA_DIR ||= path.join(__dirname, "data");

const nextConfig: NextConfig = {
  // A self-contained server (.next/standalone/server.js) for the Docker image that Coolify runs. See Dockerfile.
  output: "standalone",
  // The road and place data that lib/server/roads and lib/server/places read the first time they're asked.
  outputFileTracingIncludes: { "/api/route": ["./data/roads/*.bin"], "/api/places": ["./data/places/*.json"] },
  // `npm run dev:cloud` / `dev:test` build into their own folders, so they can run beside a plain `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // The app screens load their data in the browser, so only validate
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
