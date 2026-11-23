import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // The Docker image runs the minimal standalone server; local `npm run dev` / `npm run build` are unchanged.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  experimental: {
    agentUpgrade: "security",
  },
}

export default nextConfig
