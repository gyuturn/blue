'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Disclaimer from '@/components/Disclaimer';
import type { Announcement, StoredScoreData } from '@/types';
import { getDday, getDdayBadgeStyle } from '@/lib/announcements';
import { AnnouncementDetailContent, StatusBadge } from '@/components/announcements/AnnouncementDetailContent';
import { track } from '@/lib/analytics';

type LoadState = 'loading' | 'ready' | 'notFound' | 'error';

export default function AnnouncementDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  // 로그인 사용자가 공고 목록에서 불러온 점수만 쓴다 (#175: 비로그인 기기 저장 없음).
  // 첫 렌더는 항상 로딩 스피너라 서버/클라이언트 값이 달라도 hydration 불일치가 없다.
  const [scoreData] = useState<StoredScoreData | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const stored = sessionStorage.getItem('scoreData');
      return stored ? (JSON.parse(stored) as StoredScoreData) : null;
    } catch {
      return null;
    }
  });
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [retryKey, setRetryKey] = useState(0);

  // 공유 링크·직접 진입 지원 (#193): id로 공고 단건을 조회한다
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/announcements?id=${encodeURIComponent(id)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ data?: Announcement[] }>;
      })
      .then((json) => {
        if (cancelled) return;
        const found = (json.data ?? []).find((a) => a.id === id) ?? null;
        setAnnouncement(found);
        setLoadState(found ? 'ready' : 'notFound');
        // 공유 링크·직접 진입으로 상세를 본 경우 (#167)
        if (found) track('announcement_detail_viewed');
      })
      .catch(() => {
        if (!cancelled) setLoadState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [id, retryKey]);

  // 공유 링크로 바로 들어온 경우 history.back()은 사이트 밖으로 나가므로 목록으로 보낸다
  const goToList = () => router.push('/announcements');

  if (loadState === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-screen" role="status" aria-label="공고 불러오는 중">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (loadState !== 'ready' || !announcement) {
    const isError = loadState === 'error';
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center">
          <p className="text-lg font-bold text-gray-900 mb-2">
            {isError ? '공고를 불러오지 못했어요' : '공고를 찾을 수 없어요'}
          </p>
          <p className="text-sm text-gray-500 mb-6">
            {isError
              ? '잠시 후 다시 시도해 주세요.'
              : '마감되어 목록에서 내려갔거나 잘못된 주소일 수 있어요.'}
          </p>
          <div className="space-y-2">
            {isError && (
              <button
                onClick={() => {
                  setLoadState('loading');
                  setRetryKey((k) => k + 1);
                }}
                className="w-full py-3 border border-gray-200 text-gray-700 rounded-2xl font-semibold text-sm pressable hover:bg-gray-50"
              >
                다시 시도
              </button>
            )}
            <button
              onClick={goToList}
              className="w-full py-3 bg-blue-600 text-white rounded-2xl font-semibold text-sm pressable hover:bg-blue-700"
            >
              공고 목록으로 이동
            </button>
          </div>
        </div>
      </main>
    );
  }

  const dday = getDday(announcement.subscriptionStartDate, announcement.subscriptionEndDate);
  const ddayBadge = getDdayBadgeStyle(dday);

  return (
    <main className="min-h-screen bg-white">
      <div className="max-w-md mx-auto px-4 py-8">
        {/* 헤더 */}
        <div className="mb-6">
          <button
            onClick={goToList}
            className="flex items-center gap-1 text-gray-500 hover:text-gray-700 text-sm mb-4"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            공고 목록
          </button>

          <div className="mb-2 flex items-center gap-1.5">
            <StatusBadge status={announcement.status} />
            {dday && dday !== '마감' && (
              <span className={`rounded-full px-2.5 py-1 text-[13px] font-semibold leading-none ${ddayBadge.className}`}>
                {ddayBadge.label}
              </span>
            )}
          </div>
          <h1 className="mb-1 break-keep text-xl font-bold leading-snug text-gray-900 [overflow-wrap:anywhere]">
            {announcement.complexName}
          </h1>
          <p className="text-sm text-gray-500">{announcement.builder} · {announcement.region}</p>
        </div>

        <AnnouncementDetailContent key={announcement.id} announcement={announcement} scoreData={scoreData} />

        <button
          onClick={goToList}
          className="mb-6 mt-3 w-full rounded-2xl border border-gray-200 py-3.5 text-sm font-semibold text-gray-600 pressable hover:bg-gray-50"
        >
          목록으로 돌아가기
        </button>

        <Disclaimer />
      </div>
    </main>
  );
}
