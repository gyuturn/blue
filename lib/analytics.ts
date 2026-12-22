
// PostHog 사용자 행동 분석 (#167) — 컴포넌트는 이 파일의 함수로만 이벤트를 보낸다.
// NEXT_PUBLIC_POSTHOG_KEY가 없으면 초기화하지 않고, 모든 함수는 아무것도 하지 않는다.
import posthog from 'posthog-js';
import {
  getPostHogHosts,
  hashUserId,
  isAdminPath,
  sanitizeProperties,
  sanitizeUrl,
  toScoreRange,
  type ScoreRange,
} from '@/lib/analyticsUtils';

// 계산기 6단계 (app/calculator/page.tsx STEP_LABELS 순서와 같다)
export const CALCULATOR_STEP_IDS = ['home', 'marriage', 'family', 'subscription_account', 'region', 'children'] as const;
export type CalculatorStepId = (typeof CALCULATOR_STEP_IDS)[number];

// 핵심 이벤트 — 10개 이내로 유지한다 (무료 한도 관리)
interface AnalyticsEvents {
  calculator_started: undefined;
  calculator_step_completed: { step: CalculatorStepId };
  result_viewed: { score_range: ScoreRange };
  kakao_login_completed: undefined;
  score_saved: undefined;
  announcement_viewed: { region: string };
  announcement_detail_viewed: undefined;
  favorite_added: undefined;
}

export type AnalyticsEventName = keyof AnalyticsEvents;

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
// Vercel Preview 배포도 NODE_ENV는 production이므로 VERCEL_ENV(클라이언트용 NEXT_PUBLIC_)를 먼저 본다
const IS_PRODUCTION = process.env.NEXT_PUBLIC_VERCEL_ENV
  ? process.env.NEXT_PUBLIC_VERCEL_ENV === 'production'
  : process.env.NODE_ENV === 'production';

let initialized = false;

// 여러 번 불러도 한 번만 초기화한다. 키가 없거나 서버 렌더링 중이면 false
function ensureInit(): boolean {
  if (initialized) return true;
  if (!KEY || typeof window === 'undefined') return false;

  const hosts = getPostHogHosts(process.env.NEXT_PUBLIC_POSTHOG_HOST);
  posthog.init(KEY, {
    api_host: '/ingest', // next.config.ts rewrites로 PostHog에 전달 (광고 차단기 우회)
    ui_host: hosts.ui,
    person_profiles: 'identified_only', // 로그인 사용자만 person 생성 — 무료 한도 절약
    persistence: 'localStorage', // 익명 id·세션 정보를 쿠키가 아닌 localStorage에 둔다
    respect_dnt: true, // 브라우저 '추적 안 함(Do Not Track)'을 켜면 수집하지 않는다
    capture_pageview: false, // App Router 라우트 변경은 PostHogPageView가 직접 보낸다
    capture_pageleave: true,
    autocapture: false, // 직접 정의한 핵심 이벤트만 보낸다
    // 히트맵·데드클릭·웹 바이탈은 원격 설정으로 켜질 수 있고, 원문 URL(?data=)을 중첩 속성에 담아 before_send를 우회한다
    enable_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,
    session_recording: {
      maskAllInputs: true,
      // 녹화에 네트워크 요청이 포함되더라도 URL 쿼리(계산 입력값 등)는 지운다
      maskCapturedNetworkRequestFn: (request) => ({ ...request, name: sanitizeUrl(request.name) }),
    },
    // 개발 환경에서는 키가 있어도 운영 데이터를 오염시키지 않도록 수집·녹화를 끈다
    opt_out_capturing_by_default: !IS_PRODUCTION,
    disable_session_recording: !IS_PRODUCTION,
    // 모든 이벤트에서 URL 쿼리(?data= 등)와 IP 속성을 정리한다
    before_send: (event) => {
      if (!event) return event;
      // 운영 대시보드(/admin)에 있는 동안의 이벤트·녹화는 보내지 않는다 (#232)
      if (isAdminPath(window.location.pathname)) return null;
      return {
        ...event,
        properties: sanitizeProperties(event.properties),
        $set: sanitizeProperties(event.$set),
        $set_once: sanitizeProperties(event.$set_once),
      };
    },
  });
  initialized = true;
  return true;
}

export function initAnalytics(): void {
  try {
    ensureInit();
  } catch {
    // 분석 초기화 실패가 서비스 화면을 막지 않게 한다
  }
}

// 분석 호출은 어떤 경우에도 예외를 밖으로 던지지 않는다 (저장·즐겨찾기 흐름의 롤백을 일으키지 않도록)
function safely(fn: () => void): void {
  try {
    if (!ensureInit()) return;
    fn();
  } catch {
    // 무시
  }
}

export function track<E extends AnalyticsEventName>(
  event: E,
  ...args: AnalyticsEvents[E] extends undefined ? [] : [AnalyticsEvents[E]]
): void {
  safely(() => posthog.capture(event, args[0]));
}

export function trackResultViewed(totalScore: number): void {
  track('result_viewed', { score_range: toScoreRange(totalScore) });
}

// App Router 페이지뷰 — URL은 before_send에서 다시 한 번 정리된다
export function trackPageview(url: string): void {
  safely(() => posthog.capture('$pageview', { $current_url: sanitizeUrl(url) }));
}

// 로그인 사용자 식별 — 회원 식별자(ULID)를 SHA-256 해시로만 보낸다. 닉네임·프로필·이메일·person 속성은 보내지 않는다
export async function identifyUser(userId: string): Promise<void> {
  if (!userId) return;
  try {
    if (!ensureInit()) return;
    const distinctId = await hashUserId(userId);
    if (posthog.get_distinct_id() !== distinctId) posthog.identify(distinctId);
  } catch {
    // Web Crypto를 쓸 수 없는 환경(비보안 컨텍스트 등)은 익명으로 둔다
  }
}

// 로그아웃·탈퇴 시 익명 id를 새로 발급해 다음 사용자와 섞이지 않게 한다
export function resetAnalytics(): void {
  safely(() => posthog.reset());
}

// 개인정보 처리방침의 '이용 기록 수집 끄기' 버튼용 (#169). 거부 상태는 이 기기의 로컬 저장소에 남는다
export function isAnalyticsAvailable(): boolean {
  return Boolean(KEY) && IS_PRODUCTION;
}

// 렌더 중에 불릴 수 있으므로 초기화하지 않는다. 아직 초기화 전이면 null
export function readAnalyticsOptOut(): boolean | null {
  if (!initialized) return null;
  try {
    return posthog.has_opted_out_capturing();
  } catch {
    return true;
  }
}

export function setAnalyticsOptOut(optOut: boolean): void {
  if (!isAnalyticsAvailable()) return;
  safely(() => {
    if (optOut) {
      posthog.opt_out_capturing();
      posthog.stopSessionRecording();
    } else {
      // 화면 이용 기록은 다음 화면 이동·새로고침 때 PostHog 설정(샘플링)에 따라 다시 시작된다
      posthog.opt_in_capturing();
    }
  });
}
