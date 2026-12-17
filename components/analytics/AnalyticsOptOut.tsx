'use client';

import { useState, useSyncExternalStore } from 'react';
import { initAnalytics, isAnalyticsAvailable, readAnalyticsOptOut, setAnalyticsOptOut } from '@/lib/analytics';

// 개인정보 처리방침 7번: 브라우저 설정 없이 이 기기에서 이용 기록 수집을 끄고 켜는 버튼 (#169)
// '추적 안 함' 설정이 없는 브라우저(아이폰 사파리 등)에서도 거부할 수 있게 한다
type OptState = 'loading' | 'unavailable' | 'on' | 'off';

// 초기화는 렌더가 끝난 뒤(subscribe)에 하고, 렌더 중(getSnapshot)에는 읽기만 한다
const subscribe = (onChange: () => void) => {
  initAnalytics();
  onChange();
  return () => {};
};
// 서버 렌더링에서는 'loading', 브라우저에서는 실제 거부 상태 (하이드레이션 불일치 방지)
const readState = (): OptState => {
  if (!isAnalyticsAvailable()) return 'unavailable';
  const optedOut = readAnalyticsOptOut();
  if (optedOut === null) return 'loading';
  return optedOut ? 'off' : 'on';
};
const serverState = (): OptState => 'loading';

export default function AnalyticsOptOut() {
  const initial = useSyncExternalStore(subscribe, readState, serverState);
  const [changed, setChanged] = useState<'on' | 'off' | null>(null);
  const state = changed ?? initial;

  if (state === 'loading') return null;

  if (state === 'unavailable') {
    return (
      <p className="text-xs text-gray-500 bg-white rounded-xl border border-gray-100 p-4">
        지금은 이용 기록을 수집하지 않고 있어요.
      </p>
    );
  }

  const off = state === 'off';
  const toggle = () => {
    setAnalyticsOptOut(!off);
    setChanged(off ? 'on' : 'off');
  };

  return (
    <div className="flex items-center justify-between gap-3 bg-white rounded-xl border border-gray-100 p-4">
      <p className="text-xs text-gray-700">
        이 기기의 이용 기록 수집:{' '}
        <span className={`font-semibold ${off ? 'text-gray-500' : 'text-blue-600'}`}>{off ? '꺼짐' : '켜짐'}</span>
      </p>
      <button
        type="button"
        onClick={toggle}
        className="flex-shrink-0 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
      >
        {off ? '다시 켜기' : '수집 끄기'}
      </button>
    </div>
  );
}
