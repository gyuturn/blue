'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Disclaimer from '@/components/Disclaimer';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Switch } from '@/components/ui/Switch';
import type { Announcement, StoredScoreData } from '@/types';
import { ANNOUNCEMENT_LOOKBACK_DAYS, REGION_MAP, getDday, getDdayBadgeStyle } from '@/lib/announcements';
import { CompetitionSummary, SpecialSupplyChips } from '@/components/announcements/CompetitionInsight';
import type { AnnouncementDetail } from '@/types';
import { useFavorites } from '@/hooks/useFavorites';
import { track } from '@/lib/analytics';
import type { SessionUser } from '@/types/auth';
import Tooltip from '@/components/Tooltip';
import { TERM_MAP } from '@/lib/terms';
import { CopyButton } from '@/components/ui/CopyButton';
import { hapticTick } from '@/lib/haptics';
import { getMapSearchUrl } from '@/lib/maps';
import { KAKAO_JS_KEY } from '@/lib/kakaoMaps';
import { ALL_REGION, INITIAL_REGION, REGION_OPTIONS, getRegionQuery } from '@/lib/regions';
import { LocationDeniedError, fetchUserRegion, getLocationPermission, getUserPosition, type UserPosition } from '@/lib/userLocation';
import { isEligibilityInput, toStoredScoreData } from '@/lib/scoreStorage';
import { parseUnitArea, type MarketEstimate } from '@/lib/marketPrice';
import { CompetitionHistory } from '@/components/announcements/CompetitionHistory';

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

function formatPriceKorean(raw: string): string {
  const num = parseInt(raw.replace(/,/g, ''), 10);
  if (isNaN(num) || num <= 0) return '-';
  const 억 = Math.floor(num / 10000);
  const 만 = num % 10000;
  if (억 > 0 && 만 > 0) return `${억}억 ${만.toLocaleString('ko-KR')}만원`;
  if (억 > 0) return `${억}억`;
  return `${만.toLocaleString('ko-KR')}만원`;
}

// 주택형 코드(예: 059.7421B)의 앞 숫자 = 전용면적(㎡) → "전용 59.74㎡ · 약 18평"
function formatAreaWithPyeong(unitType: string): string | null {
  const m = unitType.trim().match(/^(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const sqm = parseFloat(m[1]);
  if (!isFinite(sqm) || sqm <= 0) return null;
  const pyeong = Math.round(sqm * 0.3025);
  return `전용 ${sqm.toFixed(2)}㎡ · 약 ${pyeong}평`;
}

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
    () => (hideExpired ? announcements.filter((a) => a.status !== '마감') : announcements),
    [announcements, hideExpired],
  );

  const filteredAnnouncements = activeTab === 'favorites'
    ? baseAnnouncements.filter(a => favoriteIds.includes(a.id))
    : baseAnnouncements;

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
              href="/calculator"
              className="pressable flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-blue-50 px-3.5 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
            >
              {scoreData ? (
                <>
                  내 점수 {scoreData.result.totalScore}점<span className="sr-only">, 다시 계산하기</span>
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
        ) : activeTab === 'map' && !listLoading ? (
          <AnnouncementMap
            key={selectedRegion}
            region={selectedRegion}
            announcements={baseAnnouncements}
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
          <AnnouncementDetail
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

function StatusBadge({ status }: { status: string | undefined }) {
  if (!status) return null;

  const styles: Record<string, string> = {
    '접수중': 'bg-green-100 text-green-700',
    '접수예정': 'bg-blue-100 text-blue-700',
    '마감': 'bg-gray-100 text-gray-500',
  };

  const cls = styles[status] ?? 'bg-gray-100 text-gray-500';

  return (
    <span className={`flex-shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold leading-none ${cls}`}>
      {status}
    </span>
  );
}

function FavoriteButton({ isFavorite, onToggle }: { isFavorite: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); hapticTick(); onToggle(); }}
      className={`pressable [--press-scale:0.8] -m-2.5 p-2.5 ${isFavorite ? 'text-red-500' : 'text-gray-400 hover:text-red-400'}`}
      aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
      aria-pressed={isFavorite}
    >
      <svg className="h-6 w-6" fill={isFavorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.3 6.3a4.5 4.5 0 000 6.4L12 20.4l7.7-7.7a4.5 4.5 0 00-6.4-6.4L12 7.6l-1.3-1.3a4.5 4.5 0 00-6.4 0z" />
      </svg>
    </button>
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
        {announcement.builder && <CardRow label="건설사">{announcement.builder}</CardRow>}
      </dl>

      <div className="mt-3 space-y-3 empty:hidden">
        <SpecialSupplyChips announcement={announcement} scoreData={scoreData} />
        {scoreData && <CompetitionSummary announcement={announcement} scoreData={scoreData} maxReasons={1} />}
      </div>
    </div>
  );
}

function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <dt className="w-11 flex-shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-keep text-gray-700 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

const COPY_ICON = (
  <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
  </svg>
);

// 주소 복사 + 네이버지도/카카오맵 바로가기 (지도에는 주소가 검색어로 자동 입력된다)
function AddressActions({ address }: { address: string }) {
  const naverMapUrl = getMapSearchUrl('naver', address);
  const kakaoMapUrl = getMapSearchUrl('kakao', address);
  const base = 'flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold pressable';

  return (
    <div className="grid grid-cols-3 gap-2">
      <CopyButton
        text={address}
        label="주소 복사"
        icon={COPY_ICON}
        className={`${base} border border-gray-200 text-gray-600 hover:bg-gray-50`}
      />
      {naverMapUrl && (
        <a
          href={naverMapUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`${base} bg-[#03C75A] text-white hover:opacity-90`}
        >
          네이버지도
        </a>
      )}
      {kakaoMapUrl && (
        <a
          href={kakaoMapUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`${base} bg-[#FEE500] text-gray-900 hover:opacity-90`}
        >
          카카오맵
        </a>
      )}
    </div>
  );
}

function AnnouncementDetail({
  announcement, scoreData, isFavorite, onToggleFavorite,
}: {
  announcement: Announcement;
  scoreData: StoredScoreData | null;
  isFavorite: boolean;
  // 없으면(비로그인) 하트 버튼을 숨긴다
  onToggleFavorite?: (a: Announcement) => void;
}) {
  const [detail, setDetail] = useState<AnnouncementDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState(false);

  const dday = getDday(announcement.subscriptionStartDate, announcement.subscriptionEndDate);
  const ddayBadge = getDdayBadgeStyle(dday);

  // 목록 API 주소가 없으면 청약홈 상세의 위치로 대체
  const address = announcement.address ?? detail?.location;
  const market = useMarketPrices(announcement.id, announcement.pblancNo ?? announcement.id, !!detail?.units.length);

  // 공고가 바뀌면 key로 다시 마운트되므로 로딩 상태 초기화가 필요 없다
  useEffect(() => {
    const houseManageNo = announcement.id;
    const pblancNo = announcement.pblancNo ?? announcement.id;
    fetch(`/api/announcements/detail?houseManageNo=${houseManageNo}&pblancNo=${pblancNo}`)
      .then((r) => r.json())
      .then((json) => {
        if (json.data) setDetail(json.data);
        else setDetailError(true);
      })
      .catch(() => setDetailError(true))
      .finally(() => setDetailLoading(false));
  }, [announcement.id, announcement.pblancNo]);

  return (
    <div className="px-5 pb-8">
      {/* 단지명 + 상태 */}
      <div className="flex items-start justify-between gap-2 mb-1">
        <h2 className="text-lg font-bold text-gray-900 leading-snug flex-1">{announcement.complexName}</h2>
        <div className="flex items-center gap-1.5 flex-shrink-0 mt-0.5">
          <StatusBadge status={announcement.status} />
          {dday && dday !== '마감' && (
            <span className={`rounded-full px-2.5 py-1 text-[13px] font-semibold leading-none ${ddayBadge.className}`}>
              {ddayBadge.label}
            </span>
          )}
          {onToggleFavorite && (
            <FavoriteButton isFavorite={isFavorite} onToggle={() => onToggleFavorite(announcement)} />
          )}
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-4">{announcement.builder} · {announcement.region}</p>

      {/* 단지 위치 */}
      {address && (
        <div className="bg-gray-50 rounded-xl p-4 mb-4">
          <SectionLabel>단지 위치</SectionLabel>
          <p className="text-sm text-gray-800 break-keep mt-2 mb-3">{address}</p>
          <AddressActions address={address} />
        </div>
      )}

      {/* 내 경쟁 분석 + 특별공급 */}
      <div className="space-y-3 mb-4">
        {scoreData && (
          <div className="bg-blue-50 rounded-xl p-3">
            <p className="text-xs font-bold text-blue-800 mb-1.5">내 경쟁 분석</p>
            <CompetitionSummary announcement={announcement} scoreData={scoreData} />
          </div>
        )}
        <SpecialSupplyChips announcement={announcement} scoreData={scoreData} />
      </div>

      <CompetitionHistory announcement={announcement} scoreData={scoreData} />

      {/* 청약홈 상세 데이터 */}
      {detailLoading ? (
        <div className="space-y-3 mb-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-10 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : detailError || !detail ? (
        /* 스크래핑 실패 시 기존 API 데이터로 폴백 */
        <div className="bg-gray-50 rounded-xl p-4 space-y-3 mb-4">
          {announcement.subscriptionStartDate && (
            <InfoRow label="청약 접수" value={`${announcement.subscriptionStartDate} ~ ${announcement.subscriptionEndDate}`} />
          )}
          {announcement.announcementDate && (
            <InfoRow label="공고일" value={announcement.announcementDate} />
          )}
          <InfoRow label="주택 유형" value={announcement.houseType} />
          {announcement.totalHouseholds !== undefined && (
            <InfoRow label="총 공급 세대수" value={`${announcement.totalHouseholds.toLocaleString()}세대`} />
          )}
        </div>
      ) : (
        <>
          {/* 기본 정보 */}
          <div className="bg-gray-50 rounded-xl p-4 space-y-3 mb-4">
            <SectionLabel>기본 정보</SectionLabel>
            {/* 목록 카드와 같은 값 (#191). 주택형별 세대수와 헷갈리지 않게 '총 공급 세대수'로 표기 */}
            {announcement.houseType && <InfoRow label="주택 유형" value={announcement.houseType} />}
            {announcement.region && <InfoRow label="지역" value={announcement.region} />}
            {announcement.totalHouseholds !== undefined ? (
              <InfoRow label="총 공급 세대수" value={`${announcement.totalHouseholds.toLocaleString()}세대`} />
            ) : (
              detail.totalSupply && <InfoRow label="총 공급 세대수" value={detail.totalSupply} />
            )}
            {announcement.totalHouseholds !== undefined && detail.totalSupply &&
              detail.totalSupply.replace(/\D/g, '') !== String(announcement.totalHouseholds) && (
                <InfoRow label="공급 규모" value={detail.totalSupply} />
              )}
            {detail.constructor && <InfoRow label="시공사" value={detail.constructor} />}
            {detail.operator && <InfoRow label="시행사" value={detail.operator} />}
            {detail.moveInDate && <InfoRow label="입주 예정" value={detail.moveInDate} highlight />}
          </div>

          {/* 청약 일정 */}
          <div className="bg-gray-50 rounded-xl p-4 mb-4">
            <SectionLabel>청약 일정</SectionLabel>
            <div className="space-y-3 mt-3">
              {detail.announcementDate && <InfoRow label="모집공고일" value={detail.announcementDate} />}
              {detail.schedule.length === 0 && (
                /* 청약홈 상세에서 접수 일정을 못 읽으면 목록 API 접수기간으로 대체, 그것도 없으면 안내 */
                announcement.subscriptionStartDate ? (
                  <InfoRow
                    label="청약 접수"
                    value={announcement.subscriptionEndDate && announcement.subscriptionEndDate !== announcement.subscriptionStartDate
                      ? `${announcement.subscriptionStartDate} ~ ${announcement.subscriptionEndDate}`
                      : announcement.subscriptionStartDate}
                  />
                ) : (
                  <p className="text-xs text-gray-500">접수 일정은 아래 &lsquo;청약홈에서 직접 보기&rsquo;에서 확인해 주세요.</p>
                )
              )}
              {detail.schedule.map((s, i) => (
                <div key={`${s.type}-${i}`} className="flex items-start gap-2 text-sm">
                  <span className="text-gray-400 w-20 flex-shrink-0 text-xs pt-0.5">{s.type}</span>
                  <div>
                    <p className="text-gray-800 font-medium text-xs">{s.localDate || s.otherDate}</p>
                    {s.place && <p className="text-gray-400 text-xs">{s.place}</p>}
                  </div>
                </div>
              ))}
              {detail.winnerDate && <InfoRow label="당첨자 발표" value={detail.winnerDate} highlight />}
              {detail.contractPeriod && <InfoRow label="계약일" value={detail.contractPeriod} />}
            </div>
          </div>

          {/* 주택형별 공급 */}
          {detail.units.length > 0 && (
            <div className="mb-4">
              <SectionLabel>주택형별 공급</SectionLabel>
              <div className="mt-3 space-y-2">
                {detail.units.map((u, i) => {
                  const areaText = formatAreaWithPyeong(u.type);
                  const area = parseUnitArea(u.type);
                  return (
                  <div key={i} className="rounded-xl border border-gray-100 bg-white px-3 py-2.5">
                    <p className="text-xs font-semibold text-gray-800 mb-1">{u.type}</p>
                    {areaText && <p className="text-xs text-gray-500 mb-1">{areaText}</p>}
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-600">
                      <span>공급 세대 <span className="font-medium text-gray-800">{u.totalCount || '-'}</span></span>
                      <span>분양가 <span className="font-medium text-gray-800">{u.price ? formatPriceKorean(u.price) : '-'}</span></span>
                    </div>
                    {area !== null && market.status !== 'off' && (
                      <MarketPriceRow
                        loading={market.status === 'loading'}
                        estimate={market.data[String(area)]}
                        price={u.price}
                      />
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* 청약홈 바로가기 */}
      <a
        href={`https://www.applyhome.co.kr/ai/aia/selectAPTLttotPblancDetail.do?houseManageNo=${announcement.id}&pblancNo=${announcement.pblancNo ?? announcement.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 w-full py-3 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
        </svg>
        청약홈에서 직접 보기
      </a>
    </div>
  );
}

type MarketState = { status: 'loading' | 'ready' | 'off'; data: Record<string, MarketEstimate | null> };

// 주택형 전용면적별 주변 실거래 시세. 키 없음·오류면 'off'로 화면에서 숨긴다.
function useMarketPrices(houseManageNo: string, pblancNo: string, enabled: boolean): MarketState {
  const key = enabled ? `${houseManageNo}|${pblancNo}` : '';
  const [result, setResult] = useState<{ key: string; state: MarketState } | null>(null);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const params = new URLSearchParams({ houseManageNo, pblancNo });
    fetch(`/api/announcements/market-price?${params.toString()}`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const state: MarketState = json.enabled && json.data ? { status: 'ready', data: json.data } : { status: 'off', data: {} };
        setResult({ key, state });
      })
      .catch(() => !cancelled && setResult({ key, state: { status: 'off', data: {} } }));
    return () => {
      cancelled = true;
    };
  }, [key, houseManageNo, pblancNo]);

  if (!key) return { status: 'off', data: {} };
  return result?.key === key ? result.state : { status: 'loading', data: {} };
}

function MarketPriceRow({ loading, estimate, price }: { loading: boolean; estimate: MarketEstimate | null | undefined; price?: string }) {
  if (loading) return <div className="mt-2 h-8 rounded-lg bg-gray-100 animate-pulse" />;
  if (estimate === undefined) {
    return <p className="mt-2 text-xs text-gray-400">이 단지는 주변 시세를 찾지 못했어요</p>;
  }
  if (estimate === null) {
    return <p className="mt-2 text-xs text-gray-400">주변에 비교할 거래가 부족해요</p>;
  }

  const supply = price ? parseInt(price.replace(/,/g, ''), 10) : NaN;
  const diff = supply > 0 ? estimate.estimate - supply : null;
  const similar = diff !== null && Math.abs(diff) <= estimate.estimate * 0.03;
  const basis = `${estimate.dong ?? '같은 시군구'} ${estimate.newOnly ? '10년 이내 ' : ''}아파트 · 최근 ${estimate.months}개월 ${estimate.count}건`;
  // 배포 직후 캐시된 옛 응답에는 아래 두 필드가 없을 수 있다
  const complexes = estimate.complexes ?? [];
  const buildAge = estimate.medianBuildYear ? new Date().getFullYear() - estimate.medianBuildYear : null;
  // 비교 단지가 대부분 10년 넘은 구축이면 차이를 좋다/나쁘다로 읽지 않도록 색을 빼고 이유를 보여준다
  const comparedWithOld = !estimate.newOnly && buildAge !== null && buildAge > 10;

  return (
    <div className="mt-2 rounded-lg bg-gray-50 px-2.5 py-2 text-xs">
      <p className="text-gray-600">
        <Tooltip
          term="주변 시세"
          definition="국토교통부 실거래가 기준, 비슷한 면적(±5㎡) 거래의 ㎡당 가격 중위값을 이 주택형 면적으로 환산한 참고용 시세예요. 실제 시세·향후 가격과 다를 수 있어요."
        >
          주변 시세
        </Tooltip>{' '}
        <span className="font-semibold text-gray-900">약 {formatPriceKorean(String(estimate.estimate))}</span>
      </p>
      {diff !== null && (
        <p className={`font-medium mt-0.5 ${similar || comparedWithOld ? 'text-gray-600' : diff > 0 ? 'text-green-600' : 'text-red-600'}`}>
          {similar
            ? '분양가가 주변 시세와 비슷해요'
            : `분양가가 약 ${formatPriceKorean(String(Math.abs(diff)))} ${diff > 0 ? '낮아요 ↓' : '높아요 ↑'}`}
        </p>
      )}
      {comparedWithOld && (
        <p className="mt-1 text-amber-700 break-keep">
          근처에 새 아파트 거래가 적어 대부분 {buildAge}년 전후 된 아파트와 비교했어요. 새 아파트는 보통 이보다 비싸게 거래돼요.
        </p>
      )}
      <p className="text-gray-400 mt-0.5">{basis}</p>
      {complexes.length > 0 && (
        <ul className="mt-1.5 space-y-1 border-t border-gray-200 pt-1.5">
          <li className="text-gray-400">비교한 단지 · 최근 거래</li>
          {complexes.map((c) => (
            <li key={`${c.dong}-${c.name}`} className="flex items-baseline justify-between gap-2">
              <span className="text-gray-700 min-w-0 truncate">
                {c.name}
                <span className="text-gray-400">
                  {c.buildYear > 0 && ` · ${c.buildYear}년`} · {Math.round(c.area)}㎡
                </span>
              </span>
              <span className="flex-shrink-0 text-gray-800 font-medium">
                {formatPriceKorean(String(c.price))}
                <span className="text-gray-400 font-normal"> ({c.dealDate.slice(2, 7).replace('-', '.')})</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InfoRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className="text-gray-400 w-20 flex-shrink-0 text-xs pt-0.5">{label}</span>
      <span className={`font-medium text-xs leading-snug ${highlight ? 'text-blue-600' : 'text-gray-800'}`}>{value}</span>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">{children}</p>;
}
