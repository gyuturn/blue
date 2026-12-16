'use client';

import * as Sentry from '@sentry/nextjs';
import Link from 'next/link';
import { useEffect } from 'react';
import './globals.css';

// 루트 레이아웃까지 깨진 렌더링 에러를 잡는 최후의 화면 (#166).
// global-error는 루트 layout을 대체하므로 <html>/<body>를 직접 렌더링한다.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ko">
      <body className="font-sans antialiased">
        <main className="flex min-h-screen items-center justify-center bg-gray-50 px-6">
          <div className="w-full max-w-sm rounded-2xl bg-white p-8 text-center shadow-sm">
            <h1 className="text-lg font-bold text-gray-900">일시적인 문제가 발생했어요</h1>
            <p className="mt-3 text-sm leading-relaxed text-gray-600">
              불편을 드려 죄송해요. 문제는 자동으로 기록되어 빠르게 확인할게요.
              <br />
              잠시 후 다시 시도해 주세요.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={reset}
                className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700"
              >
                다시 시도
              </button>
              <Link
                href="/"
                className="rounded-xl bg-gray-100 px-4 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-200"
              >
                홈으로 가기
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
