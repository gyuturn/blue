'use client';

import { canUseScore } from '@/lib/calculator';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Disclaimer from '@/components/Disclaimer';
import type { Announcement, StoredScoreData } from '@/types';
import { getDday, getDdayBadgeStyle } from '@/lib/announcements';
import { CompetitionSummary, SpecialSupplyChips } from '@/components/announcements/CompetitionInsight';
import { CompetitionHistory } from '@/components/announcements/CompetitionHistory';
import { Tooltip } from '@/components/ui/Tooltip';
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
  const statusStyle =
    announcement.status === '접수중'
      ? 'bg-green-100 text-green-700'
      : announcement.status === '접수예정'
      ? 'bg-blue-100 text-blue-700'
      : 'bg-gray-100 text-gray-500';

  return (
    <main className="min-h-screen bg-gray-50">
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

          <div className="flex items-start justify-between gap-2 mb-1">
            <h1 className="text-xl font-bold text-gray-900 leading-snug flex-1">
              {announcement.complexName}
            </h1>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {announcement.status && (
                <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${statusStyle}`}>
                  {announcement.status}
                </span>
              )}
              {dday && dday !== '마감' && (
                <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${ddayBadge.className}`}>
                  {ddayBadge.label}
                </span>
              )}
            </div>
          </div>
          <p className="text-sm text-gray-500">
            {announcement.builder} · {announcement.region} · {announcement.houseType}
          </p>
        </div>

        {/* 청약 일정 */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-4">
          <h2 className="text-sm font-bold text-gray-700 mb-4">청약 일정</h2>
          <div className="space-y-3">
            {announcement.announcementDate && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">모집공고일</span>
                <span className="font-medium text-gray-800">{announcement.announcementDate}</span>
              </div>
            )}
            {announcement.subscriptionStartDate && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">접수 시작</span>
                <span className="font-medium text-gray-800">{announcement.subscriptionStartDate}</span>
              </div>
            )}
            {announcement.subscriptionEndDate && (
              <div className="flex items-center justify-between text-sm border-t border-gray-50 pt-3">
                <span className="text-gray-500">접수 마감</span>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-gray-800">{announcement.subscriptionEndDate}</span>
                  {dday && dday !== '마감' && (
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${ddayBadge.className}`}>
                      {ddayBadge.label}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 공급 정보 */}
        {announcement.totalHouseholds !== undefined && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-4">
            <div className="flex items-center gap-2 mb-3">
              <h2 className="text-sm font-bold text-gray-700">공급 정보</h2>
              <Tooltip content="전용면적: 실제 거주 공간의 면적(베란다 제외). 분양가: 청약 당첨 시 납부 금액. 상세 내용은 공고문을 확인하세요.">
                <span className="text-blue-400 font-normal cursor-help text-xs" aria-label="도움말">전용면적·분양가 ⓘ</span>
              </Tooltip>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500">총 공급 세대수</span>
              <span className="font-bold text-gray-900">{announcement.totalHouseholds.toLocaleString()}세대</span>
            </div>
          </div>
        )}

        {/* 내 청약 분석 */}
        {scoreData && (
          <div className="bg-blue-50 rounded-2xl border border-blue-100 p-5 mb-4">
            <div className="flex items-center gap-2 mb-3">
              <h2 className="text-sm font-bold text-blue-800">내 청약 분석</h2>
              <Tooltip content="가점제: 무주택기간·부양가족·청약통장 점수로 당첨자 선정. 추첨제: 가점 없이 무작위 추첨으로 선정.">
                <span className="text-blue-400 font-normal text-xs cursor-help" aria-label="도움말">가점제·추첨제 ⓘ</span>
              </Tooltip>
            </div>
            <CompetitionSummary announcement={announcement} scoreData={scoreData} />
            <div className="mt-3">
              <SpecialSupplyChips announcement={announcement} scoreData={scoreData} />
            </div>
            {canUseScore(scoreData.input) && (
              <p className="text-xs text-blue-600 mt-2">
                내 가점 {scoreData.result.totalScore}점 / 84점 ({scoreData.result.tier}등급)
              </p>
            )}
          </div>
        )}

        <CompetitionHistory announcement={announcement} scoreData={scoreData} />

        {/* CTA 버튼 */}
        <div className="space-y-3 mb-6">
          {announcement.pdfUrl ? (
            <a
              href={announcement.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3.5 bg-blue-600 text-white rounded-2xl font-semibold text-sm pressable hover:bg-blue-700"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
              원문 공고문 보기 (청약홈)
            </a>
          ) : (
            <button
              disabled
              className="w-full py-3.5 bg-gray-100 text-gray-400 rounded-2xl font-semibold text-sm cursor-not-allowed"
            >
              공고문 없음
            </button>
          )}
          <button
            onClick={goToList}
            className="w-full py-3.5 border border-gray-200 text-gray-600 rounded-2xl font-semibold text-sm pressable hover:bg-gray-50"
          >
            목록으로 돌아가기
          </button>
        </div>

        <Disclaimer />
      </div>
    </main>
  );
}
