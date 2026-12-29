import { estimateRecognizedPayments, getDepositSummary } from './subscriptionRules.ts';
import type {
  Announcement,
  EligibilityInput,
  SpecialSupplyCounts,
  SpecialSupplyEligibility,
  StoredScoreData,
  SubscriptionStatus,
} from '@/types';

// API 응답 날짜는 이미 YYYY-MM-DD 형식으로 반환됨
function formatDate(date: string): string {
  return date ?? '';
}

// 청약 일정은 한국 날짜 기준이다. 브라우저·서버(UTC) 시간대와 상관없이
// "한국 시간 오늘"과 공고 날짜(YYYY-MM-DD)를 같은 기준(UTC 자정)으로 맞춰 일수를 센다 (#226)
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// 한국 시간 기준 오늘 날짜의 UTC 자정 타임스탬프
function kstTodayUtcMs(now: Date): number {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  return Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate());
}

// 'YYYY-MM-DD'(뒤에 시간이 붙어도 날짜만 사용)의 UTC 자정 타임스탬프, 형식이 다르면 NaN
function dateOnlyUtcMs(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

// 접수 상태 계산 (한국 날짜 기준)
export function getSubscriptionStatus(
  startDate: string,
  endDate: string,
  now: Date = new Date(),
): SubscriptionStatus | '일정미정' {
  if (!startDate || !endDate) return '일정미정';

  const today = kstTodayUtcMs(now);
  const start = dateOnlyUtcMs(startDate);
  const end = dateOnlyUtcMs(endDate);
  if (Number.isNaN(start) || Number.isNaN(end)) return '일정미정';

  if (today < start) return '접수예정';
  if (today > end) return '마감';
  return '접수중';
}

// D-day 계산 (한국 날짜 기준)
// 접수 전: 접수 시작까지 D-N, 접수 중: 마감까지 D-N (당일이면 D-day), 지나면 '마감'
export function getDday(startDate: string, endDate: string, now: Date = new Date()): string {
  if (!startDate || !endDate) return '';

  const today = kstTodayUtcMs(now);
  const start = dateOnlyUtcMs(startDate);
  const end = dateOnlyUtcMs(endDate);
  if (Number.isNaN(start) || Number.isNaN(end)) return '';

  if (today > end) return '마감';

  const target = today < start ? start : end;
  const diffDays = Math.round((target - today) / DAY_MS);
  return diffDays === 0 ? 'D-day' : `D-${diffDays}`;
}

// API SUBSCRPT_AREA_CODE_NM 필드는 단축명 사용 (서울, 경기, ...)
// 프론트에서 전체 이름(서울특별시)을 보내면 API 단축명으로 변환
export const REGION_MAP: Record<string, string> = {
  서울특별시: '서울',
  경기도: '경기',
  인천광역시: '인천',
  부산광역시: '부산',
  대구광역시: '대구',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  강원특별자치도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
};

// 전체 이름 → API 단축명 변환 (이미 단축명이면 그대로 반환)
export function resolveRegionParam(region: string): string {
  return REGION_MAP[region] ?? region;
}

// 목록 조회 범위 (#200)
// 청약홈 분양정보 API는 2020년 이후 전체 공고를 갖고 있어 한 번에 다 가져올 수 없다.
// 모집공고일 기준 최근 N일 공고를 페이지를 넘겨 가며 빠짐없이 가져온다.
// 60일: 공고 → 접수 시작이 보통 1~2주라 접수예정·접수중 공고와 최근 마감 공고까지 포함된다.
export const ANNOUNCEMENT_LOOKBACK_DAYS = 60;
export const ANNOUNCEMENT_PAGE_SIZE = 100;
// API 조건이 무시되는 등 예상 밖으로 많을 때를 위한 안전 상한 (최대 500건)
export const ANNOUNCEMENT_MAX_PAGES = 5;

// 조회 시작일 (한국 시간 기준 오늘 - N일, YYYY-MM-DD)
export function getLookbackStartDate(now: Date = new Date(), days: number = ANNOUNCEMENT_LOOKBACK_DAYS): string {
  return new Date(now.getTime() + KST_OFFSET_MS - days * DAY_MS).toISOString().slice(0, 10);
}

// 첫 페이지 응답의 건수로 추가로 가져올 페이지 번호 목록 (2페이지부터, 상한 적용)
export function getRemainingPages(
  matchCount: number,
  perPage: number = ANNOUNCEMENT_PAGE_SIZE,
  maxPages: number = ANNOUNCEMENT_MAX_PAGES,
): number[] {
  if (!Number.isFinite(matchCount) || matchCount <= perPage) return [];
  const last = Math.min(Math.ceil(matchCount / perPage), maxPages);
  const pages: number[] = [];
  for (let p = 2; p <= last; p++) pages.push(p);
  return pages;
}

// 여러 페이지 결과 병합: 중복 공고 제거 → 조회 시작일 이전 공고 제외 → 모집공고일 최신순
export function mergeAnnouncementPages(
  pages: Record<string, string>[][],
  fromDate: string,
): Record<string, string>[] {
  const seen = new Set<string>();
  const merged: Record<string, string>[] = [];
  for (const item of pages.flat()) {
    const key = item.HOUSE_MANAGE_NO != null ? String(item.HOUSE_MANAGE_NO) : undefined;
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    // API가 기간 조건을 무시해도 범위 밖 공고가 섞이지 않도록 한 번 더 거른다 (날짜 없는 공고는 유지)
    const date = item.RCRIT_PBLANC_DE ?? '';
    if (date && date < fromDate) continue;
    merged.push(item);
  }
  // 같은 날짜끼리는 API 순서를 유지 (Array.prototype.sort는 안정 정렬)
  return merged.sort((a, b) => (b.RCRIT_PBLANC_DE ?? '').localeCompare(a.RCRIT_PBLANC_DE ?? ''));
}

type AnnouncementPage = { items: Record<string, string>[]; matchCount: number };

async function fetchAnnouncementPage(
  apiKey: string,
  page: number,
  fromDate: string,
  region?: string,
  useDateCond = true,
): Promise<AnnouncementPage | null> {
  const baseUrl = 'https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/getAPTLttotPblancDetail';

  // serviceKey는 공공데이터포털 인코딩 키를 URL에 직접 삽입 (URLSearchParams 이중인코딩 방지)
  const queryParams = new URLSearchParams({
    page: String(page),
    perPage: String(ANNOUNCEMENT_PAGE_SIZE),
    returnType: 'JSON',
  });
  if (useDateCond) queryParams.append('cond[RCRIT_PBLANC_DE::GTE]', fromDate);
  if (region) {
    queryParams.append('cond[SUBSCRPT_AREA_CODE_NM::EQ]', resolveRegionParam(region));
  }

  const response = await fetch(`${baseUrl}?serviceKey=${apiKey}&${queryParams.toString()}`, {
    signal: AbortSignal.timeout(5000),
    next: { revalidate: 3600 },
  });

  if (response.status === 429) {
    console.error('[API] Rate limit exceeded');
    return null;
  }
  if (!response.ok) {
    console.error(`[API] Error: ${response.status} ${response.statusText} (page ${page})`);
    return null;
  }

  const json = await response.json();
  const items: Record<string, string>[] = json?.data ?? [];
  // 조건 검색 시 matchCount가 조건에 맞는 전체 건수, totalCount는 데이터셋 전체 건수
  const matchCount = Number(json?.matchCount ?? json?.totalCount ?? items.length);
  return { items, matchCount: Number.isFinite(matchCount) ? matchCount : items.length };
}

// 공공데이터 API 호출 (서버에서만 사용)
// null: 키 없음·API 실패 (→ 샘플 데이터), []: 정상 조회했지만 기간 내 공고 없음 (→ 빈 목록)
export async function fetchAnnouncementsFromAPI(region?: string): Promise<Announcement[] | null> {
  const apiKey = process.env.PUBLIC_DATA_API_KEY;
  if (!apiKey) {
    return null;
  }

  try {
    const fromDate = getLookbackStartDate();
    let useDateCond = true;
    let first = await fetchAnnouncementPage(apiKey, 1, fromDate, region);
    if (!first) {
      // 기간 조건이 거부되는 경우 대비: 조건 없이 재시도 (최신순 응답을 병합 단계에서 기간으로 거름)
      useDateCond = false;
      first = await fetchAnnouncementPage(apiKey, 1, fromDate, region, false);
    }
    if (!first) return null;

    // 나머지 페이지는 병렬로. 일부 페이지가 실패하면 받은 만큼만 보여준다
    const rest = await Promise.all(
      getRemainingPages(first.matchCount).map((p) =>
        fetchAnnouncementPage(apiKey, p, fromDate, region, useDateCond).catch((error) => {
          console.error(`[API] page ${p} failed:`, error);
          return null;
        }),
      ),
    );
    const items = mergeAnnouncementPages(
      [first.items, ...rest.map((r) => r?.items ?? [])],
      fromDate,
    );

    const announcements = items.map(toAnnouncement);

    return await withSpecialSupplyCounts(apiKey, announcements);
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      console.warn('[API] Timeout: serving mock data');
      return null;
    }
    console.error('[API] Unexpected error:', error);
    return null;
  }
}

// 청약홈 분양정보 API 응답 1건 → Announcement (목록·단건 조회 공용)
function toAnnouncement(item: Record<string, string>, idx: number): Announcement {
  const startDate = formatDate(item.RCEPT_BGNDE ?? '');
  const endDate = formatDate(item.RCEPT_ENDDE ?? '');
  const status = getSubscriptionStatus(startDate, endDate);

  return {
    // API가 숫자로 내려줄 수 있으므로 문자열로 고정
    id: String(item.HOUSE_MANAGE_NO ?? `api-${idx}`),
    pblancNo: String(item.PBLANC_NO ?? item.HOUSE_MANAGE_NO ?? `api-${idx}`),
    complexName: item.HOUSE_NM ?? '단지명 없음',
    builder: item.BSNS_MBY_NM ?? '건설사 없음',
    region: item.SUBSCRPT_AREA_CODE_NM ?? '',
    address: item.HSSPLY_ADRES?.trim() || undefined,
    announcementDate: formatDate(item.RCRIT_PBLANC_DE ?? ''),
    subscriptionStartDate: startDate,
    subscriptionEndDate: endDate,
    houseType: item.HOUSE_SECD_NM ?? '민영주택',
    pdfUrl: item.PBLANC_URL,
    totalHouseholds: item.TOT_SUPLY_HSHLDCO ? Number(item.TOT_SUPLY_HSHLDCO) : undefined,
    status: status === '일정미정' ? undefined : status,
    supplyKind: item.HOUSE_DTL_SECD_NM === '국민' ? '국민' : item.HOUSE_DTL_SECD_NM === '민영' ? '민영' : undefined,
    regulation: parseRegulation(item),
  };
}

// 공고 단건 조회 (#193): 목록은 최근 공고만 가져오므로 공유 링크 공고는 공고번호로 따로 조회한다
// null: 키 없음·API 실패 (→ 샘플 데이터), []: 정상 조회했지만 해당 공고 없음
export async function fetchAnnouncementByIdFromAPI(houseManageNo: string): Promise<Announcement[] | null> {
  const apiKey = process.env.PUBLIC_DATA_API_KEY;
  if (!apiKey) return null;
  try {
    const baseUrl = 'https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/getAPTLttotPblancDetail';
    const queryParams = new URLSearchParams({ page: '1', perPage: '10', returnType: 'JSON' });
    queryParams.append('cond[HOUSE_MANAGE_NO::EQ]', houseManageNo);
    const response = await fetch(`${baseUrl}?serviceKey=${apiKey}&${queryParams.toString()}`, {
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 3600 },
    });
    if (!response.ok) {
      console.error(`[API] Error: ${response.status} ${response.statusText} (id ${houseManageNo})`);
      return null;
    }
    const json = await response.json();
    const items: Record<string, string>[] = json?.data ?? [];
    // 조건이 무시돼도 다른 공고가 섞이지 않도록 공고번호로 다시 거른다
    const matched = items.map(toAnnouncement).filter((a) => a.id === houseManageNo);
    return await withSpecialSupplyCounts(apiKey, matched);
  } catch (error) {
    console.error('[API] announcement lookup failed:', error);
    return null;
  }
}

// Y/N 이외의 값(필드 누락 포함)은 '모름'으로 처리 — 잘못된 '비규제지역' 안내를 막기 위함
function parseYn(value: string | undefined): boolean | undefined {
  if (value === 'Y') return true;
  if (value === 'N') return false;
  return undefined;
}

function parseRegulation(item: Record<string, string>): Announcement['regulation'] {
  const speculationOverheated = parseYn(item.SPECLT_RDN_EARTH_AT);
  const adjustedArea = parseYn(item.MDAT_TRGET_AREA_SECD);
  if (speculationOverheated === undefined || adjustedArea === undefined) return undefined;
  return { speculationOverheated, adjustedArea, priceCap: parseYn(item.PARCPRC_ULS_AT) ?? false };
}

// 특별공급 유형별 세대수는 주택형별 API에만 있으므로 공고별로 병렬 조회해 합산
// 부가 정보이므로 어떤 이유로 실패해도 공고 목록은 그대로 반환한다
async function withSpecialSupplyCounts(apiKey: string, announcements: Announcement[]): Promise<Announcement[]> {
  try {
    const counts = await Promise.all(
      announcements.map((a) =>
        // 마감 공고는 기본 숨김이라 API 호출량 절약을 위해 생략
        a.status === '마감' || a.id.startsWith('api-') ? null : fetchSpecialSupplyCounts(apiKey, a.id),
      ),
    );
    return announcements.map((a, i) => {
      const c = counts[i];
      return c ? { ...a, specialSupplyCounts: c } : a;
    });
  } catch (error) {
    console.error('[API] special supply enrichment failed:', error);
    return announcements;
  }
}

// 공고번호로 공급위치(주소) 조회 — 청약홈 상세 스크래핑에서 주소를 못 얻을 때 사용
export async function fetchAnnouncementAddress(houseManageNo: string): Promise<string | undefined> {
  const apiKey = process.env.PUBLIC_DATA_API_KEY;
  if (!apiKey) return undefined;
  try {
    const baseUrl = 'https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/getAPTLttotPblancDetail';
    const queryParams = new URLSearchParams({ page: '1', perPage: '1', returnType: 'JSON' });
    queryParams.append('cond[HOUSE_MANAGE_NO::EQ]', houseManageNo);
    const response = await fetch(`${baseUrl}?serviceKey=${apiKey}&${queryParams.toString()}`, {
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 86400 },
    });
    if (!response.ok) return undefined;
    const json = await response.json();
    const item: Record<string, string> | undefined = json?.data?.[0];
    return item?.HSSPLY_ADRES?.trim() || undefined;
  } catch {
    return undefined;
  }
}

// 주택형별 공급 API에서 특별공급 유형별 세대수 합산 (실패 시 null → 화면에서 숨김)
async function fetchSpecialSupplyCounts(apiKey: string, houseManageNo: string): Promise<SpecialSupplyCounts | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const baseUrl = 'https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/getAPTLttotPblancMdl';
    const queryParams = new URLSearchParams({ page: '1', perPage: '100', returnType: 'JSON' });
    queryParams.append('cond[HOUSE_MANAGE_NO::EQ]', houseManageNo);

    const response = await fetch(`${baseUrl}?serviceKey=${apiKey}&${queryParams.toString()}`, {
      signal: controller.signal,
      // 특공 세대수는 공고 후 바뀌지 않으므로 길게 캐시 (API 호출량 절약)
      next: { revalidate: 21600 },
    });
    clearTimeout(timeoutId);
    if (!response.ok) {
      console.error(`[API] special supply error: ${response.status} (${houseManageNo})`);
      return null;
    }

    const json = await response.json();
    const items: Record<string, string>[] = json?.data ?? [];
    if (items.length === 0) return null;

    const sum = (key: string) => items.reduce((acc, it) => acc + (Number(it[key]) || 0), 0);
    return {
      newlyWed: sum('NWWDS_HSHLDCO'),
      firstHome: sum('LFE_FRST_HSHLDCO'),
      multiChild: sum('MNYCH_HSHLDCO'),
      newborn: sum('NWBB_HSHLDCO'),
      youth: sum('YGMN_HSHLDCO'),
      oldParents: sum('OLD_PARNTS_SUPORT_HSHLDCO'),
      institution: sum('INSTT_RECOMEND_HSHLDCO'),
      other: sum('TRANSR_INSTT_ENFSN_HSHLDCO') + sum('ETC_HSHLDCO'),
      generalTotal: sum('SUPLY_HSHLDCO'),
    };
  } catch {
    clearTimeout(timeoutId);
    return null;
  }
}

// D-Day 배지 스타일 (마감 임박도에 따른 색상 분기)
export function getDdayBadgeStyle(dday: string): { label: string; className: string } {
  if (!dday || dday === '마감') return { label: '마감', className: 'bg-gray-100 text-gray-400' };
  if (dday === 'D-day') return { label: 'D-day', className: 'bg-red-500 text-white' };

  const days = parseInt(dday.replace('D-', ''), 10);
  if (days <= 3) return { label: dday, className: 'bg-red-100 text-red-600 font-bold' };
  if (days <= 7) return { label: dday, className: 'bg-orange-100 text-orange-600 font-bold' };
  return { label: dday, className: 'bg-blue-100 text-blue-600' };
}

// 청약통장 정보를 하나라도 입력했는지. 필수 입력 도입(#248) 전 저장값은 비어 있을 수 있으므로
// 전부 비어 있어도 "통장 없음"이 아니라 "아직 모름"으로 다뤄야 한다
function hasAccountInfo(input: EligibilityInput): boolean {
  return input.subscriptionPaymentCount >= 1 || input.subscriptionBalance > 0 || !!input.subscriptionStartDate;
}

// 공고가 제공하는 특별공급 유형 목록 (세대수 + 내 자격 매칭 여부)
export interface SpecialSupplyBadge {
  key: keyof Omit<SpecialSupplyCounts, 'generalTotal'>;
  name: string;
  count: number;
  matched: boolean; // 내 입력 정보로 자격이 있는 유형
}

const SPECIAL_SUPPLY_NAMES: Record<SpecialSupplyBadge['key'], string> = {
  newlyWed: '신혼부부',
  firstHome: '생애최초',
  multiChild: '다자녀',
  newborn: '신생아',
  youth: '청년',
  oldParents: '노부모부양',
  institution: '기관추천',
  other: '기타',
};

export function getSpecialSupplyBadges(
  announcement: Announcement,
  specialSupply?: SpecialSupplyEligibility,
): SpecialSupplyBadge[] {
  const counts = announcement.specialSupplyCounts;
  if (!counts) return [];
  return (Object.keys(SPECIAL_SUPPLY_NAMES) as SpecialSupplyBadge['key'][])
    .filter((key) => counts[key] > 0)
    .map((key) => ({
      key,
      name: SPECIAL_SUPPLY_NAMES[key],
      count: counts[key],
      matched:
        !!specialSupply &&
        (key === 'newlyWed' || key === 'firstHome' || key === 'multiChild') &&
        specialSupply[key],
    }));
}

// 경쟁 분석: 라벨 + "왜 그런지" 이유 목록
export type CompetitionLevel = 'good' | 'fair' | 'hard' | 'needsInfo' | 'notApplicable';

export interface CompetitionReason {
  tone: 'plus' | 'minus' | 'info';
  text: string;
}

export interface CompetitionAnalysis {
  level: CompetitionLevel;
  label: string;
  style: string;
  reasons: CompetitionReason[];
}

const LEVEL_META: Record<CompetitionLevel, { label: string; style: string }> = {
  good: { label: '경쟁력 높음', style: 'bg-green-100 text-green-700' },
  fair: { label: '도전해볼 만함', style: 'bg-yellow-100 text-yellow-700' },
  hard: { label: '경쟁 어려울 수 있음', style: 'bg-gray-100 text-gray-600' },
  needsInfo: { label: '통장 정보 확인 필요', style: 'bg-blue-50 text-blue-700' },
  notApplicable: { label: '신청 대상 아님', style: 'bg-gray-100 text-gray-600' },
};

const TIER_DIFFICULTY: Record<StoredScoreData['result']['tier'], number> = { S: 0, A: 1, B: 2, C: 3 };

function levelFromDifficulty(d: number): CompetitionLevel {
  if (d <= 1) return 'good';
  if (d === 2) return 'fair';
  return 'hard';
}

function buildAnalysis(level: CompetitionLevel, reasons: CompetitionReason[], label?: string): CompetitionAnalysis {
  return { level, label: label ?? LEVEL_META[level].label, style: LEVEL_META[level].style, reasons };
}

function isNewlyWedTown(a: Announcement): boolean {
  return a.houseType.includes('신혼희망');
}

export function getCompetitionAnalysis(
  announcement: Announcement,
  scoreData: StoredScoreData,
): CompetitionAnalysis {
  const { input, result, specialSupply } = scoreData;
  const reasons: CompetitionReason[] = [];

  // 내가 신청할 수 있는 특별공급 (가점과 별개로 뽑으므로 플러스 요인)
  const matchedSpecial = getSpecialSupplyBadges(announcement, specialSupply).filter((b) => b.matched);
  const specialReasons: CompetitionReason[] = matchedSpecial.map((b) => ({
    tone: 'plus',
    text: `${b.name} 특별공급 ${b.count.toLocaleString()}세대 — 내 조건에 해당해요 (소득·자산 기준 충족 시 신청 가능, 가점과 별개로 뽑아요)`,
  }));

  // 통장이 없다고 답한 경우: 무주택 요건은 통과할 수 있는 공고에서만 '통장 필요'로 안내한다
  // (공공분양·신혼희망타운 유주택자는 통장을 만들어도 신청할 수 없으므로 아래에서 주택 사유를 보여준다)
  const homelessOnly = announcement.supplyKind === '국민' || isNewlyWedTown(announcement);
  if (input.hasSubscriptionAccount === false && (input.isHomeless || !homelessOnly)) {
    reasons.push({ tone: 'minus', text: '청약통장이 있어야 신청할 수 있어요 — 통장을 만들면 가입기간이 쌓이기 시작해요' });
    return buildAnalysis('notApplicable', reasons, '청약통장 필요');
  }

  // 1) 신혼희망타운: 신혼부부·예비신혼·한부모만, 청약 가점 미사용
  if (isNewlyWedTown(announcement)) {
    reasons.push({ tone: 'info', text: '신혼희망타운은 신혼부부·예비신혼부부·한부모 가정만 신청할 수 있어요' });
    reasons.push({ tone: 'info', text: '청약 가점(84점)이 아니라 소득·거주기간·납입횟수 등 별도 배점으로 뽑아요' });
    if (!specialSupply.newlyWed) {
      reasons.push({
        tone: 'minus',
        text: input.isHomeless
          ? '입력한 정보로는 신혼부부 요건(혼인 7년 이내)에 해당하지 않아요'
          : '신혼희망타운은 무주택 세대만 신청할 수 있어요',
      });
      return buildAnalysis('notApplicable', reasons, '신혼부부 전용 공고');
    }
    reasons.push({ tone: 'plus', text: '신혼부부 요건에 해당해요 — 가점이 낮아도 도전할 수 있어요' });
    return buildAnalysis('fair', reasons);
  }

  // 2) 국민주택(공공분양): 가점이 아니라 납입 횟수·저축 총액 순차제
  if (announcement.supplyKind === '국민') {
    // 공공분양은 일반·특별공급 모두 무주택 세대만 신청할 수 있다 (민영과 다른 점)
    if (!input.isHomeless) {
      reasons.push({
        tone: 'minus',
        text: '공공분양은 무주택 세대만 신청할 수 있어요 — 집이 있다고 입력하셨어요',
      });
      return buildAnalysis('notApplicable', reasons, '무주택자만 신청 가능');
    }
    // 납입 횟수를 비워 두면 순위를 판단할 수 없다 (자격이 없다는 뜻이 아님)
    if (input.subscriptionPaymentCount < 1) {
      reasons.push({
        tone: 'info',
        text: '무주택이라 청약통장이 있으면 일반공급을 신청할 수 있어요 — 납입 횟수를 입력하면 더 정확히 알려드려요',
      });
    }
    reasons.push({
      tone: 'info',
      text: '공공분양 일반공급은 가점이 아니라 전용 40㎡ 초과는 저축 총액, 40㎡ 이하는 납입 횟수가 많은 순으로 뽑아요',
    });
    if (input.subscriptionPaymentCount < 1) {
      return buildAnalysis(matchedSpecial.length > 0 ? 'fair' : 'needsInfo', [...specialReasons, ...reasons]);
    }
    // 미성년 회차 상한(제10조제4항·제5항)을 반영한 인정 납입 횟수·저축 총액 (최근 매달 냈다고 가정)
    const paid = estimateRecognizedPayments(
      input.subscriptionPaymentCount,
      input.birthDate,
      new Date(),
      input.monthlyPayment,
    );
    const count = paid.recognizedCount;
    const countLabel = paid.capped ? `인정 납입 횟수 ${count}회` : `내 납입 횟수 ${count}회`;
    let d: number;
    if (count >= 120) {
      d = 1;
      reasons.push({ tone: 'plus', text: `${countLabel} — 순차제에서 유리한 편이에요` });
    } else if (count >= 60) {
      d = 2;
      reasons.push({ tone: 'info', text: `${countLabel} — 인기 단지는 이보다 많은 경우가 많아요` });
    } else {
      d = 3;
      reasons.push({ tone: 'minus', text: `${countLabel} — 납입 횟수가 적으면 순차제에서 불리해요` });
    }
    if (paid.capped) {
      reasons.push({
        tone: 'info',
        text: `입력한 ${input.subscriptionPaymentCount}회 중 미성년자일 때 낸 회차는 최대 60회(2024년 전 회차는 24회)까지만 인정돼요 (최근 매달 냈다고 가정한 추정이라, 중간에 거른 달이 있으면 더 적을 수 있어요)`,
      });
    }
    // 저축 총액 추정 (한 달 납입액을 입력한 경우만, 등급에는 반영하지 않음)
    const total = paid.total;
    if (total !== null) {
      reasons.push({
        tone: 'info',
        text: `인정 저축 총액 약 ${total.toLocaleString('ko-KR')}만 원 (최근 매달 냈다고 가정한 추정, 2024년 11월부터 한 달 25만 원·그 전 10만 원까지 인정) — 40㎡ 초과 단지는 이 금액 순이에요`,
      });
    }
    if (matchedSpecial.length > 0 && d === 3) d = 2;
    return buildAnalysis(levelFromDifficulty(d), [...reasons, ...specialReasons]);
  }

  // 민영주택 1순위 예치금 (내 주소지·잔액 기준, 미입력이면 생략)
  const deposit = getDepositSummary(input.region, input.subscriptionBalance);
  const needsAccountInfo: CompetitionReason | null = hasAccountInfo(input)
    ? null
    : {
        tone: 'info',
        text: '일반공급은 청약통장이 있어야 신청할 수 있어요 — 통장 정보를 입력하면 더 정확히 알려드려요',
      };

  // 3-1) 유주택자: 1순위 가점제 대상에서 제외되고 추첨제로만 뽑힌다 (주택공급에 관한 규칙 제28조제6항)
  // 쓸 수 없는 가점·등급은 보여주지 않고 난이도에도 반영하지 않는다
  if (!input.isHomeless) {
    reasons.push({
      tone: 'info',
      text:
        announcement.supplyKind === '민영'
          ? '집이 있어도 일반공급은 신청할 수 있어요 — 1순위는 가점제가 아니라 추첨제로만 뽑아요'
          : '집이 있으면 민영주택만 신청할 수 있고, 공공분양이면 신청할 수 없어요 — 공고문에서 주택 종류를 확인하세요',
    });
    const reg = announcement.regulation;
    const regulated = !!reg && (reg.speculationOverheated || reg.adjustedArea);
    if (regulated) {
      reasons.push({
        tone: 'minus',
        text: '규제지역 — 추첨제 물량이 적고 무주택자를 먼저 뽑아요. 2주택 이상이면 1순위가 안 돼요',
      });
    }
    if (reg?.priceCap) {
      reasons.push({ tone: 'minus', text: '분양가상한제 적용 — 시세보다 저렴해 신청자가 몰리는 편이에요' });
    }
    if (deposit?.tone === 'minus') reasons.unshift(deposit);
    else if (deposit) reasons.push(deposit);
    if (needsAccountInfo) return buildAnalysis('needsInfo', [needsAccountInfo, ...reasons]);
    return buildAnalysis(regulated || reg?.priceCap ? 'hard' : 'fair', reasons);
  }

  // 3-2) 무주택자: 가점제 + 지역 규제·분양가상한제 반영
  let d = TIER_DIFFICULTY[result.tier];
  const tierText =
    result.tier === 'S' || result.tier === 'A'
      ? '가점제에서 유리해요'
      : result.tier === 'B'
      ? '가점제에서 평균 수준이에요'
      : '가점제에서는 불리해요';
  reasons.push({
    tone: result.tier === 'C' ? 'minus' : result.tier === 'B' ? 'info' : 'plus',
    text: `내 가점 ${result.totalScore}점(${result.tier}등급${hasAccountInfo(input) ? '' : ', 통장은 최저점으로 계산'}) — ${tierText}`,
  });

  const reg = announcement.regulation;
  if (reg) {
    if (reg.speculationOverheated || reg.adjustedArea) {
      d += 1;
      const name = reg.speculationOverheated ? '투기과열지구' : '조정대상지역';
      reasons.push({ tone: 'minus', text: `${name} — 가점제 비중이 높아 가점이 중요해요` });
    } else if (result.tier === 'B' || result.tier === 'C') {
      d -= 1;
      reasons.push({ tone: 'plus', text: '비규제지역 — 추첨제 물량이 있어 가점이 낮아도 당첨 기회가 있어요' });
    }
    if (reg.priceCap) {
      d += 1;
      reasons.push({ tone: 'minus', text: '분양가상한제 적용 — 시세보다 저렴해 신청자가 몰리는 편이에요' });
    }
  }

  // 예치금이 부족하면 1순위 자체가 어려우므로 목록 카드(이유 1개)에서도 보이게 맨 앞에, 충족이면 규제 이유 뒤에 둔다
  if (deposit?.tone === 'minus') reasons.unshift(deposit);
  else if (deposit) reasons.push(deposit);

  if (matchedSpecial.length > 0 && d >= 3) d = 2;

  if (needsAccountInfo) {
    // 특공에 해당하면 라벨('도전해볼 만함')의 근거인 특공 이유를 먼저 보여준다
    return matchedSpecial.length > 0
      ? buildAnalysis('fair', [...specialReasons, needsAccountInfo, ...reasons])
      : buildAnalysis('needsInfo', [needsAccountInfo, ...reasons]);
  }

  return buildAnalysis(levelFromDifficulty(d), [...reasons, ...specialReasons]);
}

// Mock 특공 세대수: 지정한 유형 + 노부모부양·기관추천 일부, 나머지는 일반공급
function mockCounts(
  total: number,
  partial: Pick<SpecialSupplyCounts, 'newlyWed' | 'firstHome' | 'multiChild'>,
): SpecialSupplyCounts {
  const oldParents = Math.round(total * 0.03);
  const institution = Math.round(total * 0.1);
  const special = partial.newlyWed + partial.firstHome + partial.multiChild + oldParents + institution;
  return {
    ...partial,
    newborn: 0,
    youth: 0,
    oldParents,
    institution,
    other: 0,
    generalTotal: total - special,
  };
}

// Mock 데이터
export const MOCK_ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'mock-001',
    complexName: '서울 강남 래미안 센트럴',
    builder: '삼성물산',
    region: '서울특별시',
    address: '서울특별시 강남구 개포동 12',
    announcementDate: '2026-03-10',
    subscriptionStartDate: '2026-03-22',
    subscriptionEndDate: '2026-03-24',
    houseType: '민영주택',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 350,
    specialSupplyCounts: mockCounts(350, { newlyWed: 63, firstHome: 35, multiChild: 0 }),
    supplyKind: '민영',
    regulation: { speculationOverheated: true, adjustedArea: true, priceCap: true },
  },
  {
    id: 'mock-002',
    complexName: '경기 판교 힐스테이트',
    builder: '현대엔지니어링',
    region: '경기도',
    address: '경기도 성남시 분당구 삼평동 600',
    announcementDate: '2026-03-12',
    subscriptionStartDate: '2026-03-21',
    subscriptionEndDate: '2026-03-25',
    houseType: '민영주택',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 520,
    specialSupplyCounts: mockCounts(520, { newlyWed: 94, firstHome: 0, multiChild: 42 }),
    supplyKind: '민영',
    regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
  },
  {
    id: 'mock-003',
    complexName: '부산 해운대 더샵 마리나',
    builder: '포스코이앤씨',
    region: '부산광역시',
    address: '부산광역시 해운대구 우동 1408',
    announcementDate: '2026-03-14',
    subscriptionStartDate: '2026-03-21',
    subscriptionEndDate: '2026-03-23',
    houseType: '민영주택',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 280,
    specialSupplyCounts: mockCounts(280, { newlyWed: 0, firstHome: 28, multiChild: 0 }),
    supplyKind: '민영',
    regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
  },
  {
    id: 'mock-004',
    complexName: '인천 송도 자이 더 스타',
    builder: 'GS건설',
    region: '인천광역시',
    address: '인천광역시 연수구 송도동 30',
    announcementDate: '2026-03-15',
    subscriptionStartDate: '2026-03-26',
    subscriptionEndDate: '2026-03-28',
    houseType: '민영주택',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 410,
    specialSupplyCounts: mockCounts(410, { newlyWed: 74, firstHome: 41, multiChild: 33 }),
    supplyKind: '민영',
    regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
  },
  {
    id: 'mock-005',
    complexName: '대구 수성 e편한세상',
    builder: 'DL이앤씨',
    region: '대구광역시',
    address: '대구광역시 수성구 범어동 177',
    announcementDate: '2026-03-16',
    subscriptionStartDate: '2026-03-28',
    subscriptionEndDate: '2026-03-30',
    houseType: '민영주택',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 195,
    specialSupplyCounts: mockCounts(195, { newlyWed: 0, firstHome: 0, multiChild: 0 }),
    supplyKind: '민영',
    regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
  },
  {
    id: 'mock-006',
    complexName: '경기 의정부 한양수자인',
    builder: '한양',
    region: '경기도',
    announcementDate: '2026-03-17',
    subscriptionStartDate: '2026-04-01',
    subscriptionEndDate: '2026-04-03',
    houseType: '민영주택',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 320,
    specialSupplyCounts: mockCounts(320, { newlyWed: 58, firstHome: 0, multiChild: 0 }),
    supplyKind: '민영',
    regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
  },
  {
    id: 'mock-007',
    complexName: '세종 행복도시 국민임대',
    builder: 'LH한국토지주택공사',
    region: '세종특별자치시',
    announcementDate: '2026-03-18',
    subscriptionStartDate: '2026-04-07',
    subscriptionEndDate: '2026-04-09',
    houseType: '공공임대',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 150,
    specialSupplyCounts: mockCounts(150, { newlyWed: 27, firstHome: 15, multiChild: 12 }),
    supplyKind: '국민',
    regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
  },
  {
    id: 'mock-008',
    complexName: '광주 첨단 아이파크',
    builder: 'HDC현대산업개발',
    region: '광주광역시',
    announcementDate: '2026-03-19',
    subscriptionStartDate: '2026-04-14',
    subscriptionEndDate: '2026-04-16',
    houseType: '민영주택',
    pdfUrl: 'https://www.applyhome.co.kr',
    totalHouseholds: 240,
    specialSupplyCounts: mockCounts(240, { newlyWed: 0, firstHome: 24, multiChild: 0 }),
    supplyKind: '민영',
    regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
  },
];

// 목록·좌표 API 응답의 CDN 캐시 정책 (#115)
// 청약홈 분양정보 API는 공고 등록 시 수시 반영(하루 몇 건)되고 공고→접수까지 1~2주 여유가 있어 30분+30분(stale)이면 충분하다.
// 샘플 데이터·부분 결과(isFallback)는 외부 API 일시 장애의 결과라 1분만 캐시해 복구가 빨리 반영되게 한다.
export const ANNOUNCEMENTS_CACHE_SECONDS = 1800;
export const ANNOUNCEMENTS_STALE_SECONDS = 1800;
export const ANNOUNCEMENTS_FALLBACK_CACHE_SECONDS = 60;

export function getAnnouncementsCacheControl(isFallback: boolean): string {
  if (isFallback) return `public, s-maxage=${ANNOUNCEMENTS_FALLBACK_CACHE_SECONDS}`;
  return `public, s-maxage=${ANNOUNCEMENTS_CACHE_SECONDS}, stale-while-revalidate=${ANNOUNCEMENTS_STALE_SECONDS}`;
}

// 목록·좌표 API가 함께 쓰는 공고 조회: 실데이터 → 실패 시 샘플 데이터, 접수 상태 보정
export async function loadAnnouncements(region?: string): Promise<{ announcements: Announcement[]; isMock: boolean }> {
  const apiData = await fetchAnnouncementsFromAPI(region);
  const isMock = apiData === null;
  const source = apiData === null
    ? region
      ? MOCK_ANNOUNCEMENTS.filter((a) => a.region.includes(region))
      : MOCK_ANNOUNCEMENTS
    : apiData;

  const announcements = source.map((a) => {
    if (a.status) return a;
    const computed = getSubscriptionStatus(a.subscriptionStartDate, a.subscriptionEndDate);
    return { ...a, status: computed === '일정미정' ? undefined : computed };
  });

  return { announcements, isMock };
}

// 공고 단건 조회 (#193: 상세 페이지 직접 진입·공유 링크). 없으면 null.
// 실데이터 조회가 실패(키 없음·장애)한 경우에만 샘플 데이터에서 찾는다.
export async function loadAnnouncementById(id: string): Promise<{ announcement: Announcement | null; isMock: boolean }> {
  const apiData = /^\d+$/.test(id) ? await fetchAnnouncementByIdFromAPI(id) : null;
  const isMock = apiData === null;
  const found = (apiData ?? MOCK_ANNOUNCEMENTS).find((a) => a.id === id);
  if (!found) return { announcement: null, isMock };
  if (found.status) return { announcement: found, isMock };
  const computed = getSubscriptionStatus(found.subscriptionStartDate, found.subscriptionEndDate);
  return { announcement: { ...found, status: computed === '일정미정' ? undefined : computed }, isMock };
}

// 목록 기본 순서 (#252): 접수중(마감 가까운 순) → 접수예정(시작 가까운 순) → 일정 미정 → 마감(최근 마감 순)
const STATUS_ORDER: Record<SubscriptionStatus, number> = { 접수중: 0, 접수예정: 1, 마감: 3 };
const statusOrder = (a: Announcement) => (a.status ? STATUS_ORDER[a.status] : 2);

export function sortAnnouncements(announcements: readonly Announcement[]): Announcement[] {
  return [...announcements].sort((a, b) => {
    const byStatus = statusOrder(a) - statusOrder(b);
    if (byStatus !== 0) return byStatus;
    switch (a.status) {
      case '접수중':
        return a.subscriptionEndDate.localeCompare(b.subscriptionEndDate);
      case '접수예정':
        return a.subscriptionStartDate.localeCompare(b.subscriptionStartDate);
      case '마감':
        return b.subscriptionEndDate.localeCompare(a.subscriptionEndDate);
      default:
        return 0;
    }
  });
}

// 단지명 검색 — 띄어쓰기와 영문 대소문자는 구분하지 않는다
const searchKey = (text: string) => text.normalize('NFC').replace(/\s+/g, '').toLowerCase();

export function searchAnnouncements(announcements: Announcement[], query: string): Announcement[] {
  const key = searchKey(query);
  return key ? announcements.filter((a) => searchKey(a.complexName).includes(key)) : announcements;
}

// 가점이 낮아도 다른 방법이 있다는 카드 안내. 가점제로 뽑는 민영 공고에서, 통장이 있는 무주택 C등급에게만 보여준다
// (공공분양·신혼희망타운은 가점제가 아니고, 유주택자·통장 없음은 경쟁 분석이 따로 안내한다)
export function getLowScoreHint(announcement: Announcement, scoreData: StoredScoreData): string | null {
  const { input, result } = scoreData;
  if (result.tier !== 'C' || !input.isHomeless || input.hasSubscriptionAccount === false) return null;
  if (announcement.supplyKind !== '민영' || isNewlyWedTown(announcement)) return null;
  const hasSpecialSupply = getSpecialSupplyBadges(announcement).length > 0;
  return hasSpecialSupply ? '추첨제·특별공급으로도 도전 가능' : '추첨제로도 도전 가능';
}
