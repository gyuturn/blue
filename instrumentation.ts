import * as Sentry from '@sentry/nextjs';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
  }

  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config');
  }
}

// 서버 컴포넌트·라우트 핸들러·미들웨어에서 발생한 요청 에러를 자동 수집
export const onRequestError = Sentry.captureRequestError;
