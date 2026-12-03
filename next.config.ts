import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The link-preview pictures read the logo files at request time; ship them with the server code.
  outputFileTracingIncludes: { "/**": ["./src/lib/og/*.png"] },
  // SPEC v2: the app opens on 地圖. Old v1 addresses still work.
  async redirects() {
    return [
      { source: "/", destination: "/map", permanent: false },
      { source: "/log", destination: "/map", permanent: false },
      { source: "/rankings", destination: "/pocket?tab=rank", permanent: false },
      { source: "/profile", destination: "/me", permanent: false },
    ];
  },
};

export default nextConfig;
