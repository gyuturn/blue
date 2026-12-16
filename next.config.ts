import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  output: "standalone",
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
  // CI(토큰 없음)에서 Sentry 텔레메트리 전송 안 함
  telemetry: false,
});
