# 청약 메이트 — C4 아키텍처 상세

> 기준: `main` @ `8e6cfe4` (2026-12, #174 이후). 다이어그램 요약은 [README](../../README.md#아키텍처)에 있고, 이 문서는 C4 각 레벨과 소프트웨어 아키텍처의 **점검용 상세 표**를 담는다.
> 코드가 바뀌면 이 문서의 표도 함께 고친다. 표의 모든 행은 실제 파일 경로와 1:1로 대응한다.

---

## 1. 시스템 경계 (C4 L1 보충)

| 행위자 / 외부 시스템 | 관계 | 프로토콜 | 호출 위치 |
|---|---|---|---|
| 청약 준비자 (게스트) | 가점 계산, 공고 탐색, 게스트 즐겨찾기 | HTTPS (브라우저 / PWA) | — |
| 청약 준비자 (카카오 로그인) | + 점수 계정 저장, 즐겨찾기 동기화, 회원탈퇴 | HTTPS + httpOnly 쿠키 | — |
| 카카오 인증 `kauth.kakao.com` | 인가 코드 발급, 토큰 발급·갱신 | OAuth 2.0 | `lib/auth/kakao.ts` |
| 카카오 API `kapi.kakao.com` | 사용자 정보, 연결 해제(탈퇴) | REST | `lib/auth/kakao.ts` |
| 카카오 Local `dapi.kakao.com/v2/local` | 공급위치 주소 → 좌표, 좌표 → 시·도 | REST (서버) | `lib/geocode.ts` |
| 카카오 Maps JS SDK `dapi.kakao.com/v2/maps/sdk.js` | 공고 지도 렌더링 | 브라우저에서 직접 로드 | `lib/kakaoMaps.ts` |
| 공공데이터 odcloud `api.odcloud.kr` | 청약홈 분양공고 · 주택형 · 경쟁률 · 당첨가점 · 특공 신청현황 | REST (서버) | `lib/announcements.ts`, `lib/competitionApi.ts` |
| 공공데이터 `apis.data.go.kr` (국토부 RTMS) | 아파트 매매 실거래가 | REST/XML (서버) | `lib/rtms.ts` |
| 청약홈 `www.applyhome.co.kr` | 공고 상세 HTML 스크래핑, 원문 링크 | HTTPS (서버) | `lib/applyhomeDetail.ts` |
| 네이버/카카오 지도 웹 | "지도에서 보기" 바로가기 링크 (호출 없음) | 링크 | `lib/maps.ts` |
| GitHub Actions → Vercel | CI(build·lint), CD(배포 + env 동기화) | — | `.github/workflows/*.yml` |

---

## 2. 컨테이너 (C4 L2 보충)

| 컨테이너 | 기술 | 책임 | 비고 |
|---|---|---|---|
| 브라우저 / PWA | React 19 Client Components, Tailwind v4 | 입력 폼, 가점 계산(클라이언트), 공고 목록·지도·팝업 | `app/manifest.ts`, `public/sw.js` (캐시 없는 최소 SW) |
| localStorage | Web Storage | 저장하지 않음 — 예전 키만 접속·로그아웃·탈퇴 시 삭제 (#175, #185) | `lib/deviceStorage.ts` |
| httpOnly 쿠키 | — | 세션 사용자, 카카오 access/refresh 토큰, 만료 시각, 약관 동의 | `lib/auth/session.ts`, `app/api/auth/agree` |
| Edge Middleware | Next.js Middleware (Vercel Edge) | 만료 5분 전 카카오 토큰 자동 갱신, 실패 시 쿠키 정리 | `middleware.ts` — `api/auth`, `api/announcements`, 정적 파일 제외 |
| Next.js App | Next.js 16 App Router (Vercel Serverless) | 페이지 렌더링, `/api/*` BFF, 외부 API 키 보관 | `next.config.ts` `output: standalone` |
| Next Data Cache | `fetch(..., { next: { revalidate } })`, `unstable_cache` | 외부 API 응답 서버 캐시 | 아래 캐시 표 참고 |
| Vercel Edge CDN | `Cache-Control: s-maxage` | 공개 API 응답 캐시 | 공개 API만 public 캐시 |
| Supabase Postgres | Postgres + `postgres-js` + Drizzle | 가점 이력, 즐겨찾기 | `prepare:false`, `max:1` (서버리스 + 트랜잭션 pooler) |

---

## 3. 컴포넌트 (C4 L3 보충)

### 3.1 페이지

| 경로 | 렌더링 | 하는 일 | 주요 의존 |
|---|---|---|---|
| `/` | Server | 누구에게나 공고 목록 (#246). `/announcements`와 같은 화면 | `components/announcements/AnnouncementsScreen.tsx` |
| `/calculator` | Client | 단계별 입력 | `lib/calculator.ts` |
| `/result` | Client | 가점·특별공급 결과, 로그인 시 계정 저장 | `lib/calculator.ts`, `lib/scoreSync.ts` |
| `/announcements` | Client | 공고 목록 · 지역 필터 · 지도 · 상세 팝업 · 즐겨찾기 | `/api/announcements/*`, `useFavorites` |
| `/announcements/[id]` | Client | 공고 상세 — 목록에서 넘긴 sessionStorage 값으로 렌더 | sessionStorage, `/api/announcements/competition` |
| `/agree` | Client | 약관 동의 → 로그인 진행 | `/api/auth/agree` |
| `/withdraw` | Server | 로그인 확인 후 탈퇴 폼 | `lib/auth/session.ts` |
| `/guide` · `/terms` · `/privacy` | Server (정적) | 안내 · 약관 · 개인정보처리방침 | — |

### 3.2 lib 모듈 — 레이어 분류

| 레이어 | 모듈 | 서버 전용? | 외부 I/O | 테스트 |
|---|---|---|---|---|
| Domain | `calculator.ts` | ✗ | 없음 | `tests/calculator.test.ts` |
| Domain | `competitionHistory.ts` | ✗ | 없음 | `tests/competitionHistory.test.ts` |
| Domain | `marketPrice.ts` | ✗ | 없음 | `tests/marketPrice.test.ts` |
| Domain | `lawdCode.ts` | ✗ | 없음 | `tests/lawdCode.test.ts` |
| Domain | `subscriptionRules.ts` (청약통장 자격 규칙) | ✗ | 없음 | `tests/subscriptionRules.test.ts` |
| Domain | `regions.ts` · `terms.ts` · `maps.ts` · `home.ts` | ✗ | 없음 | `regions` · `maps` · `home` 테스트 |
| Client 상태 | `scoreStorage.ts` · `scoreSync.ts` · `deviceStorage.ts` · `userLocation.ts` · `clipboard.ts` · `kakaoMaps.ts` | ✗ (브라우저) | localStorage(예전 키 삭제만) / sessionStorage / `/api/*` / Geolocation | `scoreSync` · `deviceStorage` 테스트 |
| Integration | `announcements.ts` | △ (D-day·배지·경쟁 분석 헬퍼는 클라이언트도 import) | odcloud | `announcements-cache.test.ts` |
| Integration | `competitionApi.ts` | ✓ | odcloud | — |
| Integration | `applyhomeDetail.ts` | ✓ | 청약홈 HTML | — |
| Integration | `rtms.ts` | ✓ | 국토부 RTMS | — |
| Integration | `geocode.ts` | ✓ | 카카오 Local | `geocode.test.ts` |
| Integration | `auth/kakao.ts` · `auth/session.ts` | ✓ | 카카오 OAuth · 쿠키 | — |
| Integration | `db/index.ts` · `db/schema.ts` · `dbHealth.ts` | ✓ | Supabase | — |

---

## 점검표

### A. API Route Handlers (18개)

| Method | 경로 | 인증 | 하는 일 | lib / 외부 | CDN 캐시 |
|---|---|---|---|---|---|
| GET | `/api/announcements` | 공개 | 지역별 공고 목록 (실패 시 Mock) | `announcements.ts` → odcloud | 1800s + SWR 1800s (Mock 60s) |
| GET | `/api/announcements/detail` | 공개 | 공고 상세 (청약홈 스크래핑) | `applyhomeDetail.ts` → 청약홈 | 없음 (Data Cache 3600s) |
| GET | `/api/announcements/coords` | 공개 | 공고 주소 → 좌표 (지도) | `announcements.ts` → odcloud, `geocode.ts` → 카카오 Local | 1800s (불완전 시 60s) |
| GET | `/api/announcements/competition` | 공개 | 경쟁률 · 당첨가점 · 특공 현황 | `competitionApi.ts` → odcloud | 21600s + SWR 86400s (미완 300s) |
| GET | `/api/announcements/market-price` | 공개 | 주변 실거래 시세 | `announcements.ts`(주소, odcloud) · `applyhomeDetail.ts`(청약홈) · `lawdCode.ts` · `rtms.ts` · `marketPrice.ts` | 21600s + SWR 86400s (미완 300s) |
| GET | `/api/announcements/user-region` | 공개 | 좌표 → 시·도 (첫 화면 지역) | 라우트에서 카카오 `coord2regioncode` 직접 호출 (키만 `geocode.ts`) | 30일 (미스 300s, 오류 no-store) |
| GET | `/api/auth/kakao` | 공개 | 카카오 인가 페이지로 리다이렉트 | `auth/kakao.ts` | — |
| GET | `/api/auth/kakao/callback` | 공개 | 토큰 교환 → `users` upsert·동의 확인 → ULID 세션 쿠키 설정 (미동의 시 `/agree`, DB 장애 시 로그인 실패) | `auth/kakao.ts` · `auth/session.ts` · `auth/terms.ts` | — |
| POST | `/api/auth/agree` | 세션 + 카카오 재확인 | 동의 이력 DB 저장 + `blue_terms_agreed` 쿠키 1년 | `auth/terms.ts` · `db` | — |
| GET | `/api/auth/me` | 세션 | 현재 사용자 | `auth/session.ts` | — |
| POST | `/api/auth/logout` | 없음 (쿠키 삭제만) | 쿠키 삭제 | `auth/session.ts` | — |
| POST | `/api/auth/withdraw` | 세션 + 카카오 재검증 | `verifyKakaoId` 후 DB 데이터 삭제 + 카카오 연결 해제 + 쿠키 삭제 | `auth/*` · `db` | — |
| POST | `/api/scores` | 세션 + 카카오 재확인 | 가점 결과 저장 | `db` → `subscription_scores` | — |
| GET | `/api/scores/latest` | 세션 | 최근 가점 | `db` → `subscription_scores` | — |
| GET | `/api/favorites` | 세션 | 즐겨찾기 목록 | `db` → `favorites` | — |
| POST | `/api/favorites` | 세션 + 카카오 재확인 | 즐겨찾기 추가 | `db` → `favorites` | — |
| DELETE | `/api/favorites/[id]` | 세션 | 즐겨찾기 삭제 | `db` → `favorites` | — |
| GET | `/api/health/db` | 공개 | DB 연결 진단 + 조치 힌트 | `db` · `dbHealth.ts` | — |

> "세션" = `blue_session` 쿠키의 HMAC-SHA256 서명·만료를 검증 (`getSession()`, #176). "카카오 재확인" = access token으로 `kapi /v2/user/me` 회원번호를 확인해 탈퇴(연결 끊기)된 다른 기기 세션의 쓰기를 막는다 (#139, 카카오 장애 시에는 통과). 탈퇴도 같은 방식으로 재검증한다.

### B. 서버 Data Cache (외부 API)

| 대상 | TTL | 위치 |
|---|---|---|
| odcloud 공고 목록 | 3600s | `lib/announcements.ts` |
| odcloud 공고 단건 / 주택형 | 86400s / 21600s | `lib/announcements.ts` |
| odcloud 경쟁률 조회 | 공고 조회 21600s / 경쟁률·당첨가점·특공 결과 86400s | `lib/competitionApi.ts` |
| 청약홈 상세 HTML | 3600s | `lib/applyhomeDetail.ts` |
| 카카오 Local 지오코딩 | 30일 | `lib/geocode.ts` |
| 카카오 좌표 → 시·도 | 30일 | `app/api/announcements/user-region/route.ts` |
| RTMS 실거래가 | 당월 6h / 지난 달 24h (`unstable_cache`) | `lib/rtms.ts` |

### C. 데이터 저장소

| 테이블 | 컬럼 | 제약 | 쓰는 곳 |
|---|---|---|---|
| `users` | id(ULID), external_user_id(카카오 회원번호), role, created_at, last_login_at | PK id, UNIQUE(external_user_id) | 로그인 콜백, 본인 재확인, `/admin`, `/api/auth/withdraw` |
| `terms_documents` | id(ULID), type, title, content(마크다운), effective_date, created_at | PK id, UNIQUE(type, effective_date) | `/terms`, `/privacy`, `/api/auth/agree` |
| `user_terms_agreements` | id(ULID), user_id, terms_document_id, agreed_at | UNIQUE(user_id, terms_document_id), FK → users CASCADE | 로그인 콜백, `/api/auth/agree`, 약관 게이트 |
| `subscription_scores` | id(ULID), user_id, total/housing/dependent/subscription_score, tier, special_supply(jsonb), input_snapshot(jsonb), created_at | PK id, FK user_id → users CASCADE | `/api/scores*`, `/`, `/api/auth/withdraw` |
| `favorites` | id(ULID), user_id, house_manage_no, complex_name, region, created_at | UNIQUE(user_id, house_manage_no), FK user_id → users CASCADE | `/api/favorites*`, `/api/auth/withdraw` |

| 쿠키 | 내용 | 수명 |
|---|---|---|
| `blue_session` | `base64url({ v, id(ULID), nickname, profileImage, exp })` `.` `base64url(HMAC-SHA256)` — `SESSION_SECRET`(없으면 `KAKAO_CLIENT_SECRET` 파생 키)로 서명 | 7일 (exp와 동일) |
| `blue_access_token` | 카카오 access token | `expires_in` |
| `blue_refresh_token` | 카카오 refresh token (`sameSite: strict`) | 로그인 시 7일, 갱신 시 `refresh_token_expires_in` (없으면 7일) |
| `blue_token_expires_at` | 만료 epoch(초) | 7일 |
| `blue_terms_agreed` | 사용자별로 서명한 동의 표시. DB 조회를 줄이는 캐시 | 1년 (토큰 갱신 실패 시에도 유지) |

| sessionStorage 키 | 내용 | 쓰는 곳 |
|---|---|---|
| `selectedAnnouncement` | 목록에서 고른 공고 | `/announcements` → `/announcements/[id]` |
| `scoreData` | 상세 화면 판정용 내 가점 | `/announcements/[id]` |

### D. 환경변수

| 변수 | 필수 | 용도 | 없으면 | CD 동기화 | `.env.example` |
|---|---|---|---|---|---|
| `DATABASE_URL` | ✓ | Supabase Postgres | 로그인 기능 저장 실패 | ✓ | ✗ |
| `KAKAO_CLIENT_ID` | ✓ | OAuth (지오코딩 폴백) | 로그인 불가 | ✓ | ✗ |
| `KAKAO_CLIENT_SECRET` | ✓ | OAuth | 로그인 불가 | ✓ | ✗ |
| `KAKAO_REDIRECT_URI` | ✓ | OAuth | 로그인 불가 | ✓ | ✗ |
| `SESSION_SECRET` | 권장 | 세션 쿠키 서명 (서버 전용) | `KAKAO_CLIENT_SECRET` 파생 키로 대체(경고 로그), 운영에서 둘 다 없으면 로그인 불가 | ✓ | ✓ |
| `PUBLIC_DATA_API_KEY` | ✓ | odcloud (RTMS 폴백) | Mock 공고, 경쟁률 off | ✓ | ✓ |
| `RTMS_API_KEY` | 선택 | 국토부 실거래가 | `PUBLIC_DATA_API_KEY` 사용 | ✗ | ✓ |
| `KAKAO_REST_API_KEY` | 선택 | 카카오 Local | `KAKAO_CLIENT_ID` 사용 | ✗ | ✓ |
| `NEXT_PUBLIC_KAKAO_JS_KEY` | 선택 | 지도 SDK (빌드 시 주입) | 지도 탭 숨김 | ✗ | ✓ |
| `NEXT_PUBLIC_SUPABASE_URL` | — | CI build env에만 전달, 코드 미사용 | — | — | ✗ |

---

## 4. CI/CD

```mermaid
flowchart LR
    dev["feature/issue-N-*"] -- PR --> ci["CI (ci.yml)<br/>npm ci → build → lint"]
    ci -- 통과 --> merge["squash merge → main"]
    merge --> cd["CD (cd.yml)<br/>vercel pull → env sync(공개 값 plain · 서버 전용 sensitive) → vercel build → deploy --prod"]
    cd --> prod["Vercel Production"]
```

- `npm test`(Node test runner, `--experimental-strip-types` → Node 22.6+)는 로컬/에이전트 리뷰에서만 실행되고 CI(Node 20)에는 없다.
- `Dockerfile` / `docker-compose.yml`은 standalone 빌드로 자체 호스팅이 가능하도록 남아 있으나 현재 배포 경로가 아니다.

---

## 5. 점검 포인트

README의 [점검 포인트](../../README.md#️-점검-포인트-코드-기준으로-발견된-항목) 표와 동일. 수정은 별도 이슈로 진행한다.

1. ✅ **세션 쿠키 위변조** — 해결 (#176): `blue_session`을 HMAC-SHA256으로 서명하고 `getSession()`이 서명·만료를 검증한다. 탈퇴 후 다른 기기 세션의 쓰기는 카카오 재확인으로 차단 (#139). 상세: [`issue-176-signed-session.md`](../technical/issue-176-signed-session.md)
2. 🟡 CD env sync에 선택 변수 3개 누락 — Vercel 대시보드에 수동 설정되어 있는지 확인.
3. 🟡 CI에 `npm test` 없음 — 가점 계산 회귀가 머지 게이트를 통과할 수 있음. 추가 시 CI Node를 22.6+로 올려야 한다.
   - 3-1. ✅ ~~CD env sync가 비밀값을 `"type": "plain"`으로 저장~~ → 서버 전용 값은 `sensitive`로 동기화 (#238).
   - 3-2. ⚪ `/api/auth/agree`의 `redirect` 쿼리 미검증 (오픈 리다이렉트, POST 전용).
   - 3-3. ⚪ 콜백이 약관 확인 전에 세션 쿠키를 설정 — 미동의 사용자도 로그인 상태로 `/agree`에 도달.
4. ⚪ `@supabase/supabase-js` 미사용 의존성 / CI의 `NEXT_PUBLIC_SUPABASE_URL` 미사용.
5. ⚪ Docker 파일은 배포 경로 밖.
6. ⚪ `.env.example`에 필수 변수 4개 누락.
7. ⚪ [`system-architecture.md`](system-architecture.md)는 초기 설계 문서 (superseded).
