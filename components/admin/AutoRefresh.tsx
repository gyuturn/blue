'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

const INTERVAL_MS = 60_000;

// 60초마다 서버 컴포넌트를 다시 불러온다. 탭이 숨겨져 있으면 건너뛴다 (#232)
export default function AutoRefresh({ renderedAt }: { renderedAt: number }) {
  const router = useRouter();
  const [now, setNow] = useState(renderedAt);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 5_000);
    const refresh = setInterval(() => {
      if (document.visibilityState === 'visible') startTransition(() => router.refresh());
    }, INTERVAL_MS);
    return () => {
      clearInterval(tick);
      clearInterval(refresh);
    };
  }, [router]);

  const seconds = Math.max(0, Math.round((now - renderedAt) / 1000));
  return (
    <div className="flex items-center gap-2.5">
      <span className="text-[13px] text-gray-600" aria-live="polite">
        {pending ? '갱신 중…' : seconds < 5 ? '방금 갱신' : `${seconds}초 전 갱신`}
      </span>
      <button
        type="button"
        onClick={() => startTransition(() => router.refresh())}
        className="min-h-10 rounded-lg border border-gray-300 bg-white px-3.5 text-[13px] font-medium text-gray-900 hover:bg-gray-50"
      >
        새로고침
      </button>
    </div>
  );
}
