'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

// 운영 대시보드(#232) 렌더 오류 — 외부 API 응답 모양이 바뀌어도 앱 전체(global-error)로 번지지 않게 여기서 멈춘다
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-gray-900">
      <p className="font-bold text-red-700">대시보드를 그리다 문제가 생겼어요</p>
      <p className="mt-1 text-gray-700">외부 서비스 응답이 예상과 다를 수 있어요. 오류는 Sentry에 기록됐어요.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-3 rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-medium text-gray-900 hover:bg-gray-50"
      >
        다시 시도
      </button>
    </div>
  );
}
