import type { NextConfig } from "next";
import { getPostHogHosts } from "./lib/analyticsUtils";

// PostHog 리버스 프록시 (#167) — /ingest로 보내 광고 차단기에 막히지 않게 한다
const posthogHosts = getPostHogHosts(process.env.NEXT_PUBLIC_POSTHOG_HOST);

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: `${posthogHosts.assets}/static/:path*` },
      { source: "/ingest/:path*", destination: `${posthogHosts.api}/:path*` },
    ];
  },
  // PostHog API는 끝 슬래시가 붙은 경로를 쓰므로 리다이렉트하지 않는다
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
