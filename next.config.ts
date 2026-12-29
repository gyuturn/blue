import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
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
  // 옛 도메인은 새 도메인으로 보낸다 (#252). 옛 도메인으로 만든 앱이 도메인 확인에 쓰는 assetlinks.json만 그대로 둔다
  async redirects() {
    return [
      {
        source: "/:path((?!\\.well-known/assetlinks\\.json$).*)",
        has: [{ type: "host", value: "blue-snowy\\.vercel\\.app" }],
        destination: "https://cheongyak.kro.kr/:path",
        permanent: true, // 308
      },
    ];
  },
  // PostHog API는 끝 슬래시가 붙은 경로를 쓰므로 리다이렉트하지 않는다
  skipTrailingSlashRedirect: true,
};

const hasAuthToken = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  // 소스맵은 토큰이 있는 CD 빌드에서만 업로드하고, 공개 번들에서는 항상 제거
  sourcemaps: {
    upload: hasAuthToken,
    delete: true,
  },
  widenClientFileUpload: true,
  // 광고 차단기 우회: 브라우저 이벤트를 자체 도메인(/monitoring)으로 보낸 뒤 Sentry로 전달
  tunnelRoute: "/monitoring",
  // 구 disableLogger(= bundleSizeOptimizations.excludeDebugStatements)는 쓰지 않는다:
  // Next 16.1 + Turbopack에서 compiler.define에 boolean을 넣어 "Invalid next.config" 경고가 난다.

  // Sentry SDK 자체 빌드 텔레메트리 전송 안 함
  telemetry: false,
});
