'use client';

import { canUseScore } from '@/lib/calculator';
import { useEffect, useState } from 'react';
import type { Announcement, AnnouncementDetail, StoredScoreData } from '@/types';
import { CompetitionHistory } from '@/components/announcements/CompetitionHistory';
import { CompetitionSummary, SpecialSupplyChips } from '@/components/announcements/CompetitionInsight';
import Tooltip from '@/components/Tooltip';
import { CopyButton } from '@/components/ui/CopyButton';
import { hapticTick } from '@/lib/haptics';
import { getMapSearchUrl } from '@/lib/maps';
import { parseUnitArea, type MarketEstimate } from '@/lib/marketPrice';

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

export function StatusBadge({ status }: { status: string | undefined }) {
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

export function FavoriteButton({ isFavorite, onToggle }: { isFavorite: boolean; onToggle: () => void }) {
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

// 공고 상세 본문 — 목록의 바텀시트와 공유 페이지(/announcements/[id])가 함께 쓴다 (#252)
// 단지명·상태·버튼이 있는 머리 부분은 화면마다 따로 둔다
export function AnnouncementDetailContent({
  announcement, scoreData,
}: {
  announcement: Announcement;
  scoreData: StoredScoreData | null;
}) {
  const [detail, setDetail] = useState<AnnouncementDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState(false);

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
    <div>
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
            {canUseScore(scoreData.input) && (
              <p className="mt-2 text-xs text-blue-700">
                내 가점 {scoreData.result.totalScore}점 / 84점 ({scoreData.result.tier}등급)
              </p>
            )}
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
