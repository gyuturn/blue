# 청약 메이트

> 나도 청약을 몰라서 답답해서 만들었다. 나처럼 청약이 어려운 모든 사람이 쓸 수 있어야 한다.

복잡한 **청약 가점(84점 만점)** 을 자동으로 계산하고, 내 상황에 맞는 **청약 공고**를 추천하는 서비스입니다.

| 기능 | 화면 | 핵심 코드 |
|---|---|---|
| 청약 가점 계산 (무주택 기간 · 부양가족 · 통장 가입 기간) | `/calculator` → `/result` | `lib/calculator.ts` |
| 특별공급 자격 확인 (신혼부부 · 생애최초 · 다자녀) | `/result` | `lib/calculator.ts`, `lib/scoreStorage.ts` |
| 청약 공고 목록 · 지역 필터 · 지도 · 즐겨찾기 | `/announcements` | `lib/announcements.ts` |
| 과거 경쟁률 · 당첨 가점선 | 공고 상세 팝업 | `lib/competitionApi.ts`, `lib/competitionHistory.ts` |
| 주변 실거래 시세 비교 | 공고 상세 팝업 | `lib/rtms.ts`, `lib/marketPrice.ts` |
| 카카오 로그인 · 점수 저장 · 회원탈퇴 | `/agree`, `/withdraw` | `lib/auth/*`, `lib/db/*` |

---

## 아키텍처

C4 모델 순서(Context → Container → Component)로 점점 확대해서 봅니다.
상세 표·캐시 정책은 **[docs/architecture/c4-architecture.md](docs/architecture/c4-architecture.md)** 에 있습니다.

### C4 Level 1 — System Context

누가 쓰고, 어떤 외부 시스템과 이야기하는가.

```mermaid
flowchart TB
    user(["👤 청약 준비자<br/>(게스트 / 카카오 로그인 사용자)"])
    dev(["🧑‍💻 개발자"])

    blue["🏠 <b>청약 메이트</b><br/>가점 계산 · 자격 판정 · 공고 큐레이션"]

    kakao["카카오<br/>OAuth · 사용자 API · Local API · Maps SDK"]
    odcloud["공공데이터포털 odcloud<br/>청약홈 분양정보 · 경쟁률/당첨가점"]
    rtms["공공데이터포털 apis.data.go.kr<br/>국토부 아파트 매매 실거래가"]
    applyhome["청약홈 웹사이트<br/>applyhome.co.kr (공고 상세 HTML)"]
    github["GitHub<br/>소스 · Actions CI/CD"]

    user -- "가점 계산 · 공고 탐색 (HTTPS)" --> blue
    blue -- "로그인 · 토큰 갱신 · 연결 해제" --> kakao
    blue -- "주소→좌표 · 좌표→시도" --> kakao
    user -. "지도 SDK 직접 로드" .-> kakao
    blue -- "공고 · 경쟁률 조회" --> odcloud
    blue -- "실거래가 조회" --> rtms
    blue -- "공고 상세 스크래핑" --> applyhome
    dev -- "push / PR" --> github
    github -- "Vercel 배포" --> blue
```

### C4 Level 2 — Container

무엇이 어디서 실행되고, 데이터는 어디에 저장되는가.

```mermaid
flowchart TB
    user(["👤 사용자"])

    subgraph client["사용자 기기"]
        spa["<b>브라우저 / PWA</b><br/>React 19 Client Components<br/>Tailwind v4 · Kakao Maps JS"]
        ls[("localStorage<br/>개인 데이터 저장 안 함<br/>(예전 키 정리만)")]
        ck[("httpOnly Cookies<br/>세션 · 카카오 토큰 · 약관 동의")]
        sw["Service Worker<br/>(설치 요건용, 캐시 없음)"]
    end

    subgraph vercel["Vercel"]
        cdn["<b>Edge CDN</b><br/>정적 에셋 · s-maxage 응답 캐시"]
        mw["<b>Edge Middleware</b><br/>middleware.ts<br/>카카오 토큰 자동 갱신"]
        app["<b>Next.js 16 App (Serverless)</b><br/>Server Components · Route Handlers /api/*"]
        dc[("Next Data Cache<br/>fetch revalidate · unstable_cache")]
    end

    db[("<b>Supabase Postgres</b><br/>subscription_scores · favorites<br/>Drizzle ORM / postgres-js")]
    ext["외부 API<br/>카카오 · odcloud · RTMS · 청약홈"]

    user --> spa
    spa -. 예전 키 삭제 .-> ls
    spa --> cdn
    cdn --> mw --> app
    ck -. "요청마다 전송" .-> mw
    app <--> dc
    app -- "TCP (pooler, prepare:false)" --> db
    dc -- "HTTPS" --> ext
```

### C4 Level 3 — Component (Next.js App 내부)

```mermaid
flowchart LR
    subgraph pages["Pages (app/)"]
        P_home["/ (page.tsx)"]
        P_calc["/calculator · /result"]
        P_ann["/announcements<br/>/announcements/[id]"]
        P_auth["/agree · /withdraw"]
        P_static["/guide · /terms · /privacy"]
    end

    subgraph api["Route Handlers (app/api/)"]
        A_ann["announcements<br/>· detail · coords<br/>· competition · market-price<br/>· user-region"]
        A_auth["auth/kakao · callback<br/>agree · me · logout · withdraw"]
        A_user["scores · scores/latest<br/>favorites · favorites/[id]"]
        A_health["health/db"]
    end

    subgraph domain["Domain — 순수 함수 (클라이언트·서버 공용)"]
        D_calc["calculator.ts<br/>가점 · 특별공급"]
        D_hist["competitionHistory.ts"]
        D_mp["marketPrice.ts · lawdCode.ts"]
        D_misc["subscriptionRules · regions<br/>terms · home · maps"]
    end

    subgraph cstate["Client 상태 — 브라우저 전용"]
        C_store["scoreStorage.ts · scoreSync.ts<br/>userLocation.ts · kakaoMaps.ts"]
    end

    subgraph infra["Integration — 서버 전용"]
        I_ann["announcements.ts<br/>(D-day·배지 헬퍼는 클라이언트도 import)"]
        I_cmp["competitionApi.ts"]
        I_det["applyhomeDetail.ts"]
        I_rtms["rtms.ts"]
        I_geo["geocode.ts"]
        I_kakao["auth/kakao.ts · auth/session.ts"]
        I_db["db/index.ts · db/schema.ts"]
    end

    P_calc --> D_calc & C_store
    P_ann --> A_ann & A_user
    P_ann --> D_hist & D_mp
    P_home --> I_db
    P_auth --> A_auth

    A_ann --> I_ann & I_cmp & I_det & I_rtms & I_geo
    A_ann --> D_hist & D_mp
    A_auth --> I_kakao
    A_auth --> I_db
    A_user --> I_kakao & I_db
    A_health --> I_db

    I_ann & I_cmp --> X_od[("odcloud")]
    I_rtms --> X_rtms[("RTMS")]
    I_det --> X_ah[("청약홈")]
    I_geo & I_kakao --> X_kk[("카카오")]
    I_db --> X_db[("Supabase")]
```

### 최종 소프트웨어 아키텍처

어떤 기술로, 어디서 돌고, 데이터는 어디에 두는지 한눈에 보는 그림입니다.

```mermaid
flowchart TB
    subgraph CLIENT["💻 Client — 브라우저 / PWA"]
        WEB["<b>React 19 · TypeScript</b><br/>Tailwind CSS v4 · Pretendard"]
        MAP["Kakao Maps JS SDK"]
        STORE[("Cookie · local/sessionStorage")]
    end

    subgraph VERCEL["▲ Vercel — Hosting"]
        CDN["Edge Network / CDN"]
        MW["Edge Middleware<br/>토큰 자동 갱신"]
        NEXT["<b>Next.js 16 App Router</b><br/>Server Components · Route Handlers /api/*"]
        CACHE[("Next Data Cache")]
    end

    subgraph BACK["Backend Services"]
        PG[("<b>Supabase PostgreSQL</b><br/>Drizzle ORM · postgres.js<br/>가점 이력 · 즐겨찾기")]
        KAKAO["<b>Kakao OAuth 2.0</b><br/>로그인 · 토큰 · 연결 해제"]
        EXT["<b>외부 데이터 API</b><br/>공공데이터포털 odcloud (공고·경쟁률)<br/>국토부 실거래가 · Kakao Local · 청약홈"]
    end

    subgraph DEVOPS["⚙️ CI/CD"]
        GH["GitHub"] --> CI["Actions CI<br/>build · lint"] --> CD["Actions CD<br/>Vercel CLI"]
    end

    WEB --- STORE
    WEB --> MAP
    WEB -- HTTPS --> CDN --> MW --> NEXT
    NEXT <--> CACHE
    NEXT --> PG
    NEXT --> KAKAO
    CACHE --> EXT
    CD -- 배포 --> VERCEL
```

| 영역 | 기술 | 역할 |
|---|---|---|
| Frontend | Next.js 16 (App Router) · React 19 · TypeScript | 화면, 가점 계산(브라우저에서 실행) |
| Styling | Tailwind CSS v4 · Pretendard | 디자인 시스템 |
| Backend | Next.js Route Handlers · Edge Middleware | `/api/*` API, 외부 API 키 보관, 토큰 갱신 |
| Database | Supabase PostgreSQL · Drizzle ORM · postgres.js | 가점 이력 · 즐겨찾기 저장 |
| 인증 | Kakao OAuth 2.0 + httpOnly 쿠키 | 로그인 · 세션 |
| 외부 데이터 | 공공데이터포털(odcloud, 국토부 RTMS) · Kakao Local/Maps · 청약홈 | 공고 · 경쟁률 · 실거래가 · 지도 |
| 캐시 | Next Data Cache · Vercel CDN | 외부 API 호출 최소화 |
| 호스팅 | Vercel (Serverless + Edge) | 운영 배포 |
| CI/CD | GitHub Actions (`ci.yml`, `cd.yml`) | PR 빌드·린트 검사 → main 머지 시 자동 배포 |
| 앱 | PWA (`manifest.ts`, `sw.js`) | 홈 화면 설치 |

**주요 설계 결정**

| 관점 | 결정 | 근거 / 위치 |
|---|---|---|
| 배포 형태 | 모놀리식 Next.js 1개 → Vercel | `.github/workflows/cd.yml` |
| 가점 계산 위치 | **클라이언트** (서버 왕복 없음, 로그인 사용자만) | `lib/calculator.ts` |
| 비로그인 범위 | 공고 조회만 — 계산기·결과는 로그인 게이트, 기기 저장 없음 (#175) | `app/calculator/layout.tsx`, `app/result/layout.tsx` |
| 인증 | 카카오 OAuth → httpOnly 쿠키, Middleware가 만료 5분 전 갱신 | `lib/auth/*`, `middleware.ts` |
| 영속 데이터 | 가점 이력 · 즐겨찾기 **2개 테이블만** | `lib/db/schema.ts` |
| 공고 데이터 | DB에 저장하지 않음 — 외부 API를 캐시해서 사용 | `lib/announcements.ts` |
| 캐시 | ① Next Data Cache(revalidate) ② CDN `s-maxage` ③ 공개 API는 Middleware 제외 | `middleware.ts` matcher |
| 장애 대응 | API 키 없음/실패 시 Mock 공고 · `enabled:false` 응답으로 화면 유지 | `loadAnnouncements()` |
| 품질 게이트 | PR → CI(build · lint) → squash merge → CD | `.github/workflows/ci.yml` |

---

## 점검표 (요약)

> 전체 표(API 18개 · 외부 연동 · 환경변수 · 캐시 TTL)는 [c4-architecture.md](docs/architecture/c4-architecture.md#점검표)를 보세요.

| 저장소 | 무엇을 | 위치 |
|---|---|---|
| Supabase `subscription_scores` | 로그인 사용자의 가점 결과 이력 | `lib/db/schema.ts` |
| Supabase `favorites` | 로그인 사용자의 즐겨찾기 공고 (user_id + house_manage_no 유니크) | `lib/db/schema.ts` |
| localStorage | 저장하지 않음 — 예전 키(게스트 점수·즐겨찾기·지역, 계산기 임시저장 `blue_calc_draft_v2` 등)를 접속·로그아웃·탈퇴 시 삭제 (#175, #185) | `lib/deviceStorage.ts`, `components/layout/LegacyStorageCleanup.tsx` |
| sessionStorage | 목록 → 상세 페이지로 넘기는 `selectedAnnouncement` · `scoreData` | `app/announcements/**` |
| httpOnly Cookie | `blue_session` · `blue_access_token` · `blue_refresh_token` · `blue_token_expires_at` · `blue_terms_agreed` | `lib/auth/session.ts` |

### ⚠️ 점검 포인트 (코드 기준으로 발견된 항목)

| # | 심각도 | 내용 | 위치 |
|---|---|---|---|
| 1 | 🔴 | `blue_session` 쿠키가 **서명되지 않은 JSON** — 쿠키의 `id`를 바꾸면 타인의 점수·즐겨찾기 조회·추가·삭제, 홈(`/`) 최근 점수 카드 노출 가능 (탈퇴 API만 카카오 재검증) | `lib/auth/session.ts` `getSession()` |
| 2 | 🟡 | CD가 동기화하는 환경변수에 `RTMS_API_KEY` · `KAKAO_REST_API_KEY` · `NEXT_PUBLIC_KAKAO_JS_KEY` 없음 (Vercel 대시보드 수동 설정인지 확인 필요) | `.github/workflows/cd.yml` |
| 3 | 🟡 | CI가 `npm test`를 돌리지 않음 — 가점 계산 회귀 테스트가 머지 게이트에 없음. 추가하려면 CI Node 20 → 22.6+ 상향 필요(`--experimental-strip-types`) | `.github/workflows/ci.yml` |
| 3-1 | 🟡 | CD가 `KAKAO_CLIENT_SECRET` · `DATABASE_URL`을 Vercel에 `"type": "plain"`으로 저장 (encrypted/sensitive 아님) | `.github/workflows/cd.yml` |
| 3-2 | ⚪ | `/api/auth/agree`의 `redirect` 쿼리 미검증 — 절대 URL이면 외부로 리다이렉트 (POST 전용이라 영향 낮음) | `app/api/auth/agree/route.ts` |
| 4 | ⚪ | `@supabase/supabase-js` 의존성 미사용 (DB는 `postgres` 드라이버로 직접 연결) | `package.json` |
| 5 | ⚪ | `Dockerfile` · `docker-compose.yml`은 실제 배포 경로(Vercel)에 쓰이지 않음 | 루트 |
| 6 | ⚪ | `.env.example`에 필수 변수 `DATABASE_URL` · `KAKAO_CLIENT_ID` · `KAKAO_CLIENT_SECRET` · `KAKAO_REDIRECT_URI` 누락 | `.env.example` |
| 7 | ⚪ | `docs/architecture/system-architecture.md`는 초기 설계(Next 14 · Vercel KV)로 현재와 다름 | 해당 문서 상단 안내 |

---

## 로컬 실행

```bash
npm install
cp .env.example .env.local   # 아래 필수 변수 중 빠진 것은 직접 추가
npm run dev                  # http://localhost:3000
npm test                     # 단위 테스트 (Node 22.6+ 필요)
```

필요한 환경변수: `DATABASE_URL`, `KAKAO_CLIENT_ID`, `KAKAO_CLIENT_SECRET`, `KAKAO_REDIRECT_URI`, `PUBLIC_DATA_API_KEY`
(선택: `RTMS_API_KEY`, `KAKAO_REST_API_KEY`, `NEXT_PUBLIC_KAKAO_JS_KEY`) — 키가 없어도 Mock 데이터로 화면은 뜹니다.

## 문서

- [C4 아키텍처 상세](docs/architecture/c4-architecture.md)
- [API 설계](docs/architecture/api-design-v2.md)
- [기술 설계 문서들](docs/technical/)
- [에이전트 개발 파이프라인](docs/agents/agent-system-design.md)
