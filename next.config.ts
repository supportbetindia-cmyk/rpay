import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  
  experimental:
    process.env.NODE_ENV === "development"
      ? {
          serverActions: {
            allowedOrigins: ["localhost:3000", "*.devtunnels.ms"],
          },
        }
      : {},
};

export default nextConfig;
