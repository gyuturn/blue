import { scrubBreadcrumb, scrubEvent } from './sentryScrub';

/**
 * 서버·edge·클라이언트 공통 Sentry 옵션 (#166).
 * DSN이 없으면 enabled: false — 로컬·CI에서는 아무것도 전송하지 않는다.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

export const sentryBaseOptions = {
  dsn,
  enabled: Boolean(dsn),
  // 클라이언트 번들에서는 VERCEL_ENV가 노출되지 않으므로 NEXT_PUBLIC_VERCEL_ENV(Vercel 시스템 변수)를 먼저 본다
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  // 무료 한도 관리: 트랜잭션은 10%만 샘플링
  tracesSampleRate: 0.1,
  sendDefaultPii: false,
  beforeSend: scrubEvent,
  beforeSendTransaction: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
};
