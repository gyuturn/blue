import * as Sentry from '@sentry/nextjs';
import { sentryBaseOptions } from '@/lib/sentryOptions';

// Session Replay는 사용하지 않는다 (무료 한도·개인정보). 행동 분석은 #167(PostHog)에서 처리.
Sentry.init(sentryBaseOptions);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
