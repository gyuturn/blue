'use client';

import { useEffect, useRef, useState } from 'react';
import { copyText } from '@/lib/clipboard';
import { SITE_URL } from '@/lib/site';

// 공유 창을 띄우고, 지원하지 않거나 실패하면 링크를 복사한다 (#252)
export function ShareButton({ title, path }: { title: string; path: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleShare = async () => {
    const url = `${SITE_URL}${path}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // 사용자가 공유 창을 닫은 경우
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    setState((await copyText(url)) ? 'copied' : 'failed');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setState('idle'), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      className="pressable flex items-center gap-1 rounded-full bg-gray-100 px-3 py-2 text-[13px] font-semibold leading-none text-gray-700 hover:bg-gray-200"
    >
      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15V3m0 0L8 7m4-4l4 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
      </svg>
      <span aria-live="polite">
        {state === 'copied' ? '링크를 복사했어요' : state === 'failed' ? '복사하지 못했어요' : '공유'}
      </span>
    </button>
  );
}
