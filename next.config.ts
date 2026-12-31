import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `make local` serves from its own folder, so that a build does not break what is being looked at.
  distDir: process.env.LIBOX_DIST_DIR || ".next",
  // For the image of the test environment (deploy/sandbox). `next start` does not serve what this leaves.
  output: process.env.LIBOX_STANDALONE ? "standalone" : undefined,
};

export default nextConfig;
