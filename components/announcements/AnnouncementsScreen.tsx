'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Disclaimer from '@/components/Disclaimer';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Switch } from '@/components/ui/Switch';
import type { Announcement, StoredScoreData } from '@/types';
import {
  ANNOUNCEMENT_LOOKBACK_DAYS,
  REGION_MAP,
  getDday,
  getDdayBadgeStyle,
  getLowScoreHint,
  searchAnnouncements,
  sortAnnouncements,
} from '@/lib/announcements';
import { CompetitionSummary, SpecialSupplyChips } from '@/components/announcements/CompetitionInsight';
import { AnnouncementDetailContent, FavoriteButton, StatusBadge } from '@/components/announcements/AnnouncementDetailContent';
import { useFavorites } from '@/hooks/useFavorites';
import { track } from '@/lib/analytics';
import type { SessionUser } from '@/types/auth';
import Tooltip from '@/components/Tooltip';
import { TERM_MAP } from '@/lib/terms';
import { ShareButton } from '@/components/ui/ShareButton';
import { KAKAO_JS_KEY } from '@/lib/kakaoMaps';
import { ALL_REGION, INITIAL_REGION, REGION_OPTIONS, getRegionQuery } from '@/lib/regions';
import { LocationDeniedError, fetchUserRegion, getLocationPermission, getUserPosition, type UserPosition } from '@/lib/userLocation';
import { isEligibilityInput, resultUrl, toStoredScoreData } from '@/lib/scoreStorage';

const AnnouncementMap = dynamic(() => import('@/components/announcements/AnnouncementMap'), { ssr: false });
// 시트의 애니메이션 라이브러리가 첫 화면을 늦추지 않게 따로 받는다 (#242)
const loadBottomSheet = () => import('@/components/ui/BottomSheet').then((m) => m.BottomSheet);
type BottomSheetComponent = Awaited<ReturnType<typeof loadBottomSheet>>;
const MAP_ENABLED = !!KAKAO_JS_KEY;

// 자동 확인 결과가 이보다 늦으면 이미 보고 있는 화면을 바꾸지 않는다
const AUTO_APPLY_WINDOW_MS = 5000;

// idle: 확인 전 / prompt: [내 위치] 칩으로 요청 가능 / locating: 확인 중 / ready: 내 시·도 확인됨
// failed: 버튼으로 요청했는데 실패(안내 표시) / unavailable: 거부·미지원(조용히 전체 공고)
type LocationStatus = 'idle' | 'prompt' | 'locating' | 'ready' | 'failed' | 'unavailable';

export default function AnnouncementsScreen({ loginFailed = false }: { loginFailed?: boolean }) {
  const router = useRouter();
  const [scoreData, setScoreData] = useState<StoredScoreData | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  // 네트워크 오류·서버 오류를 '공고 0건'과 구분해 안내한다 (#194)
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRegion, setSelectedRegion] = useState(INITIAL_REGION);
  // 사용자가 지역 칩을 직접 고르면 위치 결과로 덮어쓰지 않는다 (#137)
  const regionTouchedRef = useRef(false);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const [userRegion, setUserRegion] = useState<string | null>(null);
  const [userPosition, setUserPosition] = useState<UserPosition | null>(null);
  const [locationFailReason, setLocationFailReason] = useState<'denied' | 'error' | null>(null);
  const [isMock, setIsMock] = useState(false);
  const [hideExpired, setHideExpired] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);
  const [sessionUser, setSessionUser] = useState<SessionUser | null | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'all' | 'favorites' | 'map'>('all');
  // 공고 상세(바텀시트) 열기 — 목록·지도 모두 여기로 연다 (#167)
  const openDetail = (announcement: Announcement) => {
    setSelectedAnnouncement(announcement);
    track('announcement_detail_viewed');
  };

  // next/dynamic은 처음 열 때 Suspense 때문에 약 0.3초 늦게 뜬다. 화면이 뜬 뒤 미리 받아 두고 바로 그린다.
  // 받기에 실패했으면 공고를 누를 때 다시 시도하고, 그래도 안 되면 상세 페이지로 보낸다.
  const [BottomSheet, setBottomSheet] = useState<BottomSheetComponent | null>(null);
  useEffect(() => {
    if (BottomSheet) return;
    let ignore = false;
    loadBottomSheet()
      .then((component) => {
        if (!ignore) setBottomSheet(() => component);
      })
      .catch(() => {
        if (ignore || !selectedAnnouncement) return;
        setSelectedAnnouncement(null);
        router.push(`/announcements/${selectedAnnouncement.id}`);
      });
    return () => {
      ignore = true;
    };
  }, [BottomSheet, selectedAnnouncement, router]);

  const authReady = sessionUser !== undefined;
  // 비로그인은 공고 조회만 — 즐겨찾기 UI를 숨긴다 (#175)
  const isLoggedIn = !!sessionUser;
  const { favoriteIds, toggle: toggleFavorite } = useFavorites(authReady ? isLoggedIn : null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => setSessionUser(u))
      .catch(() => setSessionUser(null));
  }, []);

  // 점수는 로그인 사용자만 — 이 탭에서 방금 계산한 점수(sessionStorage)를 먼저, 없으면 계정의 최근 기록 (#175)
  useEffect(() => {
    if (sessionUser === undefined) return;
    if (sessionUser === null) {
      // 세션이 만료돼 비로그인이 된 탭에 이전 점수가 남아 상세 화면에 보이지 않게 한다
      try {
        sessionStorage.removeItem('scoreData');
      } catch {}
      setAuthChecked(true);
      return;
    }
    let cancelled = false;
    const loadScore = async () => {
      try {
        const raw = sessionStorage.getItem('scoreData');
        if (raw) {
          setScoreData(JSON.parse(raw));
          setAuthChecked(true);
          return;
        }
      } catch {}

      let fromAccount: StoredScoreData | null = null;
      try {
        const latestRes = await fetch('/api/scores/latest');
        if (latestRes.status === 200) {
          const latest = await latestRes.json();
          if (isEligibilityInput(latest.inputSnapshot)) {
            fromAccount = toStoredScoreData(latest.inputSnapshot, new Date(latest.createdAt).getTime());
          }
        }
      } catch {}
      if (cancelled) return;

      if (fromAccount) {
        try {
          sessionStorage.setItem('scoreData', JSON.stringify(fromAccount));
        } catch {}
        setScoreData(fromAccount);
      }
      // 점수가 없으면 점수 없이 공고 표시
      setAuthChecked(true);
    };

    loadScore();
    return () => {
      cancelled = true;
    };
  }, [sessionUser]);

  useEffect(() => {
    // 위치로 지역이 바로 바뀌므로, 늦게 도착한 이전 지역 응답이 새 결과를 덮어쓰지 않게 한다
    let cancelled = false;
    const fetchData = async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const res = await fetch(`/api/announcements${getRegionQuery(selectedRegion)}`);
        if (!res.ok) throw new Error(`announcements ${res.status}`);
        const json = await res.json();
        if (cancelled) return;
        setAnnouncements(json.data ?? []);
        setIsMock(json.isMock ?? false);
        // 지역별 공고 목록 조회 (#167) — 취소된(늦게 온·StrictMode) 요청은 세지 않는다
        track('announcement_viewed', { region: selectedRegion });
      } catch {
        if (!cancelled) {
          setAnnouncements([]);
          setLoadError(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, [selectedRegion, reloadKey]);

  // 위치 확인 → 내 시/도 (#137). 실패하면 전체 공고 그대로
  // fromButton: 사용자가 [내 위치]를 눌렀으면 칩 선택 여부와 상관없이 내 시/도로 바꾸고, 실패 이유를 알려준다
  const locateUser = async (fromButton: boolean) => {
    const startedAt = Date.now();
    // 버튼으로 요청하면 그 전의 칩 선택은 무시하되, 확인 중에 다시 칩을 누르면 그 선택을 존중한다
    if (fromButton) regionTouchedRef.current = false;
    setLocationStatus('locating');
    const fail = (denied: boolean) => {
      if (!fromButton) {
        // 자동 확인 실패는 조용히 넘기고 [내 위치] 칩으로 다시 시도할 수 있게 둔다
        setLocationStatus('prompt');
        return;
      }
      setLocationFailReason(denied ? 'denied' : 'error');
      setLocationStatus('failed');
    };
    try {
      const position = await getUserPosition();
      setUserPosition(position);
      const region = await fetchUserRegion(position);
      if (!region) {
        fail(false);
        return;
      }
      setUserRegion(region);
      setLocationStatus('ready');
      const inTime = Date.now() - startedAt <= AUTO_APPLY_WINDOW_MS;
      if (!regionTouchedRef.current && (fromButton || inTime)) setSelectedRegion(region);
    } catch (error) {
      fail(error instanceof LocationDeniedError);
    }
  };

  // 진입 시: 이미 허용했으면 바로 확인, 아직이면 [내 위치] 칩을 보여준다
  useEffect(() => {
    let cancelled = false;
    getLocationPermission().then((permission) => {
      if (cancelled) return;
      if (permission === 'granted') {
        locateUser(false);
        return;
      }
      setLocationStatus(permission === 'prompt' ? 'prompt' : 'unavailable');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 지도 탭이 다시 그려질 때 범위가 초기화되지 않도록 배열을 고정한다
  const baseAnnouncements = useMemo(
    () => sortAnnouncements(hideExpired ? announcements.filter((a) => a.status !== '마감') : announcements),
    [announcements, hideExpired],
  );
  const searchedAnnouncements = useMemo(
    () => searchAnnouncements(baseAnnouncements, searchText),
    [baseAnnouncements, searchText],
  );
  const isSearching = searchText.trim() !== '';

  const filteredAnnouncements = activeTab === 'favorites'
    ? searchedAnnouncements.filter(a => favoriteIds.includes(a.id))
    : searchedAnnouncements;

  const tabOptions: { value: typeof activeTab; label: ReactNode }[] = [{ value: 'all', label: '전체 공고' }];
  if (isLoggedIn) {
    tabOptions.push({
      value: 'favorites',
      label: (
        <>
          <span className="text-red-500" aria-hidden>♥</span> 즐겨찾기
          {favoriteIds.length > 0 && (
            <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-xs text-red-600">{favoriteIds.length}</span>
          )}
        </>
      ),
    });
  }
  if (MAP_ENABLED) tabOptions.push({ value: 'map', label: <><span aria-hidden>🗺</span> 지도</> });

  // 점수 확인 전에 카드를 그리면 경쟁 분석이 뒤늦게 끼어들어 목록이 밀리므로 함께 기다린다
  const listLoading = loading || !authChecked;

  const selectRegion = (region: string) => {
    regionTouchedRef.current = true;
    // 지역 칩은 고정돼 있어 목록 중간에서도 누를 수 있다. 새 목록은 처음부터 보여준다
    window.scrollTo(0, 0);
    setSelectedRegion(region);
  };

  const chipClass = (selected: boolean) =>
    `flex-shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold pressable ${
      selected ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
    }`;

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-md px-4 pb-8 pt-3 md:max-w-3xl lg:max-w-5xl">
        {loginFailed && (
          <p role="alert" className="mb-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
            로그인하지 못했어요. 잠시 후 다시 시도해 주세요.
          </p>
        )}

        {/* 제목 + 내 점수 — 목록이 바로 보이도록 안내 배너 대신 버튼 하나만 둔다 (#246) */}
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
          <h1 className="whitespace-nowrap text-2xl font-bold text-gray-900">
            청약 공고
            {!listLoading && !loadError && activeTab !== 'map' && (
              <span className="ml-1.5 text-blue-600 tabular-nums">{filteredAnnouncements.length}</span>
            )}
          </h1>
          {authChecked && (
            <Link
              href={scoreData ? resultUrl(scoreData.input, true) : '/calculator'}
              // 생년월 등이 든 결과 주소를 누르기 전에 미리 요청하지 않는다
              prefetch={scoreData ? false : undefined}
              className="pressable flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-blue-50 px-3.5 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
            >
              {scoreData ? (
                <>
                  내 점수 {scoreData.result.totalScore}점<span className="sr-only">, 저장된 결과 보기</span>
                </>
              ) : (
                '내 점수 알아보기'
              )}
              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          )}
        </div>

        {/* 단지명 검색 — 전체·즐겨찾기·지도에 모두 적용된다 (#252) */}
        <div className="relative mt-3 md:max-w-md">
          <svg className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-5.2-5.2M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z" />
          </svg>
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="단지명 검색"
            placeholder="단지명 검색"
            value={searchText}
            onChange={(e) => {
              // 검색하는 동안 자동 위치 확인이 지역을 바꾸지 않게 한다
              regionTouchedRef.current = true;
              setSearchText(e.target.value);
            }}
            className="w-full rounded-2xl border border-gray-200 bg-white py-3 pl-11 pr-11 text-base text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchText && (
            <button
              type="button"
              aria-label="검색어 지우기"
              onClick={() => setSearchText('')}
              className="pressable absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-2.5 text-gray-400 hover:text-gray-600"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </div>

        {/* 전체 / 즐겨찾기 / 지도 — 고를 것이 하나뿐이면 숨긴다 */}
        {tabOptions.length > 1 && (
          <div className="mt-3 md:max-w-md">
            <SegmentedControl
              label="공고 보기 방식"
              value={activeTab}
              onChange={(tab) => {
                regionTouchedRef.current = true;
                setActiveTab(tab);
              }}
              options={tabOptions}
            />
          </div>
        )}

        {/* 지역 — 목록을 내려도 헤더 아래에 남는다 */}
        <div className="sticky top-14 z-20 -mx-4 bg-gray-50">
          <div role="group" aria-label="지역 선택" className="flex gap-2 overflow-x-auto px-4 py-3 scrollbar-hide md:flex-wrap">
            {(locationStatus === 'prompt' || locationStatus === 'failed' || locationStatus === 'locating') && (
              <button
                type="button"
                onClick={() => {
                  window.scrollTo(0, 0);
                  locateUser(true);
                }}
                disabled={locationStatus === 'locating'}
                className={chipClass(false)}
              >
                <span aria-hidden>📍</span> {locationStatus === 'locating' ? '위치 확인 중…' : '내 위치'}
              </button>
            )}
            {locationStatus === 'ready' && userRegion && (
              <button
                type="button"
                aria-pressed={selectedRegion === userRegion}
                onClick={() => selectRegion(userRegion)}
                className={chipClass(selectedRegion === userRegion)}
              >
                <span aria-hidden>📍</span> 내 위치 {REGION_MAP[userRegion] ?? userRegion}
              </button>
            )}
            {REGION_OPTIONS.filter((region) => locationStatus !== 'ready' || region !== userRegion).map((region) => (
              <button
                key={region}
                type="button"
                aria-pressed={selectedRegion === region}
                onClick={() => selectRegion(region)}
                className={chipClass(selectedRegion === region)}
              >
                {REGION_MAP[region] ?? region}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[13px] text-gray-500">
            최근 {ANNOUNCEMENT_LOOKBACK_DAYS}일{' '}
            <Tooltip term={TERM_MAP.gonggoPyo.term} definition={TERM_MAP.gonggoPyo.shortDef}>모집공고</Tooltip>
          </p>
          <Switch label="마감 포함" checked={!hideExpired} onChange={(checked) => setHideExpired(!checked)} />
        </div>

        {locationStatus === 'failed' && (
          <p role="status" className="mb-3 text-[13px] text-gray-500">
            {locationFailReason === 'denied'
              ? '위치 권한이 꺼져 있어요. 브라우저 설정에서 켜면 내 지역 공고를 먼저 볼 수 있어요.'
              : '위치를 확인하지 못했어요. 지역을 직접 골라 주세요.'}
          </p>
        )}

        {/* Mock data notice */}
        {!loading && !loadError && isMock && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl">
            <p className="text-xs text-amber-700">
              API 키를 설정하면 실제 데이터를 확인할 수 있어요. 현재는 샘플 데이터를 표시하고 있습니다.
              실제 공고는{' '}
              <a
                href="https://www.applyhome.co.kr"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold"
              >
                청약홈
              </a>
              에서 확인하세요.
            </p>
          </div>
        )}

        {/* Announcements Map / List */}
        {!loading && loadError ? (
          <div className="text-center py-12" role="alert">
            <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            </div>
            <p className="text-gray-700 font-medium">공고를 불러오지 못했어요</p>
            <p className="text-gray-400 text-sm mt-1">인터넷 연결을 확인해 주세요</p>
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-4 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
            >
              다시 시도
            </button>
          </div>
        ) : !listLoading && isSearching && filteredAnnouncements.length === 0 ? (
          <div className="py-12 text-center" role="status">
            <p className="break-keep font-medium text-gray-500 [overflow-wrap:anywhere]">
              &lsquo;{searchText.trim()}&rsquo; 검색 결과가 없어요
            </p>
            <p className="mt-1 text-sm text-gray-400">
              {selectedRegion !== ALL_REGION
                ? `${selectedRegion} 공고에서만 찾았어요`
                : hideExpired
                ? "마감된 공고는 '마감 포함'을 켜면 찾을 수 있어요"
                : '단지명을 다시 확인해 주세요'}
            </p>
            <div className="mt-4 flex justify-center gap-5">
              <button type="button" onClick={() => setSearchText('')} className="text-sm font-semibold text-blue-600 underline">
                검색어 지우기
              </button>
              {selectedRegion !== ALL_REGION && (
                <button type="button" onClick={() => selectRegion(ALL_REGION)} className="text-sm font-semibold text-blue-600 underline">
                  전체 지역에서 찾기
                </button>
              )}
            </div>
          </div>
        ) : activeTab === 'map' && !listLoading ? (
          <AnnouncementMap
            key={selectedRegion}
            region={selectedRegion}
            announcements={searchedAnnouncements}
            onOpenDetail={openDetail}
            userPosition={userPosition}
            centerOnUser={selectedRegion === ALL_REGION || selectedRegion === userRegion}
          />
        ) : listLoading ? (
          <div className="grid gap-3 md:grid-cols-2" role="status" aria-label="공고 불러오는 중">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-52 bg-white rounded-3xl p-5 border border-gray-100 animate-pulse"
              >
                <div className="h-5 bg-gray-100 rounded w-1/3 mb-4" />
                <div className="h-6 bg-gray-200 rounded w-3/4 mb-3" />
                <div className="h-4 bg-gray-100 rounded w-1/2 mb-5" />
                <div className="h-4 bg-gray-100 rounded w-2/3" />
              </div>
            ))}
          </div>
        ) : filteredAnnouncements.length === 0 ? (
          <div className="text-center py-12">
            {activeTab === 'favorites' ? (
              <>
                <div className="text-4xl mb-3">♡</div>
                <p className="text-gray-500 font-medium">즐겨찾기한 공고가 없어요</p>
                <p className="text-gray-400 text-sm mt-1">
                  {selectedRegion !== ALL_REGION
                    ? `${selectedRegion} 공고 중에는 즐겨찾기가 없어요`
                    : '마음에 드는 공고의 하트를 눌러보세요'}
                </p>
                {selectedRegion !== ALL_REGION && favoriteIds.length > 0 && (
                  <button
                    onClick={() => {
                      regionTouchedRef.current = true;
                      setSelectedRegion(ALL_REGION);
                    }}
                    className="mt-4 text-sm font-semibold text-blue-600 underline"
                  >
                    전체 지역 즐겨찾기 보기
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                </div>
                <p className="text-gray-500 font-medium">해당 지역 공고가 없습니다</p>
                <p className="text-gray-400 text-sm mt-1">다른 지역을 선택해 보세요</p>
                {selectedRegion !== ALL_REGION && (
                  <button
                    onClick={() => {
                      regionTouchedRef.current = true;
                      setSelectedRegion(ALL_REGION);
                    }}
                    className="mt-4 text-sm font-semibold text-blue-600 underline"
                  >
                    전체 지역 공고 보기
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredAnnouncements.map((item) => (
              <AnnouncementCard
                key={item.id}
                announcement={item}
                scoreData={scoreData}
                onSelect={openDetail}
                isFavorite={favoriteIds.includes(item.id)}
                onToggleFavorite={isLoggedIn ? toggleFavorite : undefined}
              />
            ))}
          </div>
        )}

        <Disclaimer />
      </div>

      {selectedAnnouncement && BottomSheet && (
        <BottomSheet isOpen={!!selectedAnnouncement} onClose={() => setSelectedAnnouncement(null)}>
          <AnnouncementSheet
            key={selectedAnnouncement.id}
            announcement={selectedAnnouncement}
            scoreData={scoreData}
            isFavorite={favoriteIds.includes(selectedAnnouncement.id)}
            onToggleFavorite={isLoggedIn ? toggleFavorite : undefined}
          />
        </BottomSheet>
      )}
    </main>
  );
}

function AnnouncementCard({
  announcement, scoreData, onSelect, isFavorite, onToggleFavorite,
}: {
  announcement: Announcement;
  scoreData: StoredScoreData | null;
  onSelect: (a: Announcement) => void;
  isFavorite: boolean;
  // 없으면(비로그인) 하트 버튼을 숨긴다
  onToggleFavorite?: (a: Announcement) => void;
}) {
  const dday = getDday(announcement.subscriptionStartDate, announcement.subscriptionEndDate);
  const ddayBadge = getDdayBadgeStyle(dday);

  const lowScoreHint = scoreData ? getLowScoreHint(announcement, scoreData) : null;

  const summary = [
    announcement.region,
    announcement.houseType,
    announcement.totalHouseholds !== undefined && `${announcement.totalHouseholds.toLocaleString()}세대`,
  ].filter(Boolean).join(' · ');

  // 주소 복사·지도·청약홈 바로가기는 카드를 누르면 열리는 상세에 있다 (#246)
  return (
    <div
      onClick={() => onSelect(announcement)}
      className="flex min-w-0 cursor-pointer flex-col rounded-3xl border border-gray-100 bg-white p-5 shadow-sm pressable-card hover:border-blue-100 hover:shadow-md"
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <StatusBadge status={announcement.status} />
          {dday && dday !== '마감' && (
            <span className={`rounded-full px-2.5 py-1 text-[13px] font-semibold leading-none ${ddayBadge.className}`}>
              {ddayBadge.label}
            </span>
          )}
        </div>
        {onToggleFavorite && (
          <FavoriteButton isFavorite={isFavorite} onToggle={() => onToggleFavorite(announcement)} />
        )}
      </div>

      <h2 className="mt-3 break-keep text-lg font-bold leading-snug text-gray-900 [overflow-wrap:anywhere]">
        {/* 키보드·스크린리더로도 상세를 열 수 있게 제목을 버튼으로 둔다 (클릭은 카드가 받는다) */}
        <button type="button" className="text-left">{announcement.complexName}</button>
      </h2>
      <p className="mt-1 text-[15px] text-gray-600">{summary}</p>

      <dl className="mt-3 space-y-1.5 text-sm">
        {announcement.subscriptionStartDate && (
          <CardRow label="접수">
            <span className="font-semibold text-gray-900">
              {announcement.subscriptionStartDate} ~ {announcement.subscriptionEndDate}
            </span>
          </CardRow>
        )}
        {announcement.address && <CardRow label="위치">{announcement.address}</CardRow>}
        {announcement.builder && <CardRow label="사업주체">{announcement.builder}</CardRow>}
      </dl>

      <div className="mt-3 space-y-3 empty:hidden">
        <SpecialSupplyChips announcement={announcement} scoreData={scoreData} />
        {scoreData && <CompetitionSummary announcement={announcement} scoreData={scoreData} maxReasons={1} />}
        {lowScoreHint && <p className="text-xs font-medium text-blue-700">{lowScoreHint}</p>}
      </div>
    </div>
  );
}

function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="w-14 flex-shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-keep text-gray-700 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

// 바텀시트 안의 공고 상세
function AnnouncementSheet({
  announcement, scoreData, isFavorite, onToggleFavorite,
}: {
  announcement: Announcement;
  scoreData: StoredScoreData | null;
  isFavorite: boolean;
  // 없으면(비로그인) 하트 버튼을 숨긴다
  onToggleFavorite?: (a: Announcement) => void;
}) {
  const dday = getDday(announcement.subscriptionStartDate, announcement.subscriptionEndDate);
  const ddayBadge = getDdayBadgeStyle(dday);

  return (
    <div className="px-5 pb-8">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <StatusBadge status={announcement.status} />
          {dday && dday !== '마감' && (
            <span className={`rounded-full px-2.5 py-1 text-[13px] font-semibold leading-none ${ddayBadge.className}`}>
              {ddayBadge.label}
            </span>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-4">
          <ShareButton title={announcement.complexName} path={`/announcements/${announcement.id}`} />
          {onToggleFavorite && (
            <FavoriteButton isFavorite={isFavorite} onToggle={() => onToggleFavorite(announcement)} />
          )}
        </div>
      </div>
      <h2 className="mb-1 break-keep text-lg font-bold leading-snug text-gray-900 [overflow-wrap:anywhere]">
        {announcement.complexName}
      </h2>
      <p className="mb-4 text-sm text-gray-500">{announcement.builder} · {announcement.region}</p>
      <AnnouncementDetailContent announcement={announcement} scoreData={scoreData} />
    </div>
  );
}
