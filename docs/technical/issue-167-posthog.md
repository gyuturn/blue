# #167 PostHog 사용자 행동 분석

## 구성

| 파일 | 역할 |
|---|---|
| `lib/analytics.ts` | PostHog 초기화 + 타입 안전 래퍼(`track`, `trackResultViewed`, `trackPageview`, `identifyUser`, `resetAnalytics`). 컴포넌트는 이 파일로만 호출한다 |
| `lib/analyticsUtils.ts` | 순수 함수: 점수 구간(`toScoreRange`), US/EU 호스트(`getPostHogHosts`), URL·속성 정리(`sanitizeUrl`, `sanitizeProperties`), id 해시(`hashUserId`) — `tests/analyticsUtils.test.ts` |
| `components/analytics/PostHogProvider.tsx` | 모듈 로드 시 초기화, App Router 페이지뷰 수동 전송(Suspense 안의 `usePathname`/`useSearchParams`) |
| `components/analytics/AnalyticsIdentify.tsx` | 로그인 상태(Header)에서 해시 id로 `identify`, 로그인 직후 1회 `kakao_login_completed` |
| `next.config.ts` | `/ingest/*` → PostHog 리버스 프록시(광고 차단기 우회), `skipTrailingSlashRedirect` |
| `middleware.ts` | matcher에서 `ingest` 제외 (토큰 갱신 대상 아님) |

- `NEXT_PUBLIC_POSTHOG_KEY`가 없으면 초기화하지 않고 모든 호출은 no-op이다. 로컬·CI는 키 없이 빌드된다.
- 개발 환경(`NODE_ENV !== 'production'`)에서는 키가 있어도 `opt_out_capturing_by_default`와 `disable_session_recording`으로 수집·녹화를 끈다.
- Sentry(#166)와 충돌하지 않도록 `instrumentation-client.ts`는 쓰지 않는다.

## init 옵션

| 옵션 | 값 | 이유 |
|---|---|---|
| `api_host` | `/ingest` | 리버스 프록시 |
| `ui_host` | `https://us.posthog.com` (EU 호스트면 `https://eu.posthog.com`) | |
| `person_profiles` | `identified_only` | 로그인 사용자만 person 생성 |
| `persistence` | `localStorage` | 익명 id·세션 정보를 쿠키 없이 브라우저 localStorage에 저장 |
| `respect_dnt` | `true` | 브라우저 '추적 안 함(Do Not Track)'이 켜져 있으면 수집 안 함 |
| `capture_pageview` | `false` | 라우트 변경 시 `$pageview` 수동 전송 |
| `capture_pageleave` | `true` | |
| `autocapture` | `false` | 핵심 이벤트만 (한도 관리) |
| `session_recording` | `maskAllInputs: true`, 네트워크 요청 URL 쿼리 제거 | |
| `opt_out_capturing_by_default` / `disable_session_recording` | 개발 환경에서만 `true` | 운영 데이터 오염 방지 |
| `before_send` | URL 속성의 쿼리 제거(utm_*, `from`, `login`만 유지), `$ip` 속성 제거 | 결과 화면 `?data=`에 생년월일 등 입력값이 있음 |

## 이벤트

| 이벤트 | 발생 지점 | 속성 |
|---|---|---|
| `$pageview` | `PostHogProvider` — 경로·쿼리 변경 시 (같은 URL 중복 방지) | `$current_url`(정리된 URL) |
| `calculator_started` | `app/calculator/page.tsx` 진입 1회 | - |
| `calculator_step_completed` | 계산기 [다음]/[내 점수 보기] 클릭 | `step`: `home` / `marriage` / `family` / `subscription_account` / `region` / `children` |
| `result_viewed` | `app/result/page.tsx` — 같은 결과 링크당 1회 | `score_range`: `0-9` … `70-79`, `80-84` |
| `kakao_login_completed` | 로그인 콜백이 남긴 1회용 쿠키(`blue_login_event`, 10분)를 첫 화면의 `AnalyticsIdentify`가 읽고 지운 뒤 전송 | - |
| `score_saved` | 결과 화면 계정 저장 성공(`saved`) | - |
| `announcement_viewed` | 공고 목록 조회 성공(지역 변경 포함) | `region` (시/도 또는 `전체`) |
| `announcement_detail_viewed` | 공고 상세 바텀시트 열기(목록·지도), 상세 페이지 `/announcements/[id]` 직접 진입 시 공고 조회 성공 | - |
| `favorite_added` | `hooks/useFavorites.ts` 즐겨찾기 추가 서버 저장 성공 | - |

## 개인정보 원칙

- `identify`는 회원 식별자 ULID(`SessionUser.id`)를 그대로 보내지 않고 `SHA-256("blue-analytics:" + id)` 해시로만 보낸다.
- 닉네임·프로필 이미지·이메일·person 속성은 보내지 않는다. 점수는 10점 구간만 보낸다.
- 로그아웃·탈퇴 시 `posthog.reset()`으로 익명 id를 새로 발급한다.
- IP: 클라이언트에서 끌 수 없으므로 PostHog 프로젝트 설정에서 **Discard client IP data**를 켠다(아래 수동 작업).
- 세션 녹화는 입력값을 가리지만 화면에 보이는 텍스트(결과 화면 점수 등)는 녹화된다. 샘플링을 낮게 유지한다.

## 환경변수

| 이름 | 등록 위치 | 기본값 |
|---|---|---|
| `NEXT_PUBLIC_POSTHOG_KEY` | GitHub Secret (CD가 Vercel로 동기화, #166) | 없음 → 비활성 |
| `NEXT_PUBLIC_POSTHOG_HOST` | GitHub Secret (선택) | `https://us.i.posthog.com` (EU면 `https://eu.i.posthog.com`) |

빌드 시점에 값이 들어가므로(`NEXT_PUBLIC_*`, rewrites) 변경 후 재배포해야 한다.

## PostHog 대시보드 설정 (수동)

1. **퍼널**: Product analytics → New insight → Funnels → 단계 `calculator_started` → `result_viewed` → `kakao_login_completed` → `score_saved`, 전환 기간 1일, 저장.
2. **세션 녹화 샘플링**: Settings → Session replay → 녹화 켜기, Sampling 10~20%, Minimum duration 5초 정도로 시작해 월 5천 건 안에서 조정. Network capture는 끈 채로 둔다.
3. **IP 폐기**: Settings → Project → **Discard client IP data** 켜기.
4. **결제 한도 $0**: Organization → Billing에서 결제 수단을 등록하지 않거나, 각 상품(Product analytics, Session replay)의 Billing limit을 $0으로 설정해 무료 한도 초과 시 수집이 멈추게 한다.
