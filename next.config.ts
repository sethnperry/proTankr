console.log("NEXT_PUBLIC_SUPABASE_URL =", process.env.NEXT_PUBLIC_SUPABASE_URL);

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The build a report came from: Vercel's commit, short. Blank in local development.
  env: { NEXT_PUBLIC_APP_VERSION: (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7) },
};

export default nextConfig;
