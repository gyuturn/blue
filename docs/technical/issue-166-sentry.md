# #166 Sentry 에러 추적 연동 (무료 플랜)

## 구성

| 파일 | 역할 |
|------|------|
| `instrumentation.ts` | `register()`에서 런타임별 설정 로드(`sentry.server.config.ts` / `sentry.edge.config.ts`), `onRequestError = Sentry.captureRequestError`로 서버 요청 에러 자동 수집 |
| `instrumentation-client.ts` | 브라우저 init, `onRouterTransitionStart` export |
| `lib/sentryOptions.ts` | 서버·edge·클라이언트 공통 옵션 |
| `lib/sentryScrub.ts` | `beforeSend`/`beforeSendTransaction` 개인정보 스크러버 (테스트: `tests/sentryScrub.test.ts`) |
| `app/global-error.tsx` | 루트 렌더링 에러 수집 + 한국어 안내 화면 |
| `next.config.ts` | `withSentryConfig` (`@sentry/nextjs/config`에서 import — v11부터 경로 변경) |
| `middleware.ts` | matcher에서 `/monitoring`(터널) 제외 |
| `.github/workflows/cd.yml` | env 동기화(빈 값 skip), sync 뒤 `vercel pull` 재실행, Build에 Sentry 토큰 주입 |

- SDK: `@sentry/nextjs` 11.x
- DSN(`NEXT_PUBLIC_SENTRY_DSN`)이 없으면 `enabled: false` → 로컬·CI는 키 없이 빌드/실행된다.
- `tracesSampleRate: 0.1`, Session Replay 미사용, `sendDefaultPii: false`
- 스크러버: `request.cookies` 제거, `Cookie`/`Set-Cookie`/`Authorization`/`Proxy-Authorization`/`X-Forwarded-For`/`X-Real-IP` 헤더 제거, `user`는 `id`만 남김(email·username(카카오 닉네임)·ip_address 제거), `request.url`·`query_string`의 `code`/`state`/`*token` 쿼리 값은 `[Filtered]`로 치환(카카오 OAuth 콜백 대비)
- 서버·edge는 `sentryServerOptions`(`tracePropagationTargets: []`)를 써서 외부 요청에 `sentry-trace`·`baggage` 헤더를 붙이지 않는다. `apis.data.go.kr`이 `baggage` 헤더를 HTTP 400으로 차단하기 때문이다(#255). 브라우저는 SDK 기본값(같은 도메인만)을 유지한다.
- `environment`: `NEXT_PUBLIC_VERCEL_ENV ?? VERCEL_ENV ?? NODE_ENV`
- 서버 에러는 `onRequestError`로 자동 수집되므로 기존 `console.error`(`describeDbError` 등)는 Vercel 로그용으로 그대로 두고, 별도 `captureException`을 추가하지 않는다.

### 광고 차단기 우회 터널 (`tunnelRoute: '/monitoring'`)
브라우저는 이벤트를 `/monitoring`으로 보내고, Vercel 빌드에서 SDK가 `app/sentry-tunnel/route.js`를 자동 생성 + `content-type: application/x-sentry-envelope` 요청을 그 라우트로 rewrite한다(생성 파일은 `.gitignore` 처리). 11.x에서 `tunnelRoute`는 deprecated(대안: 브라우저 `tunnel: true` + 서버 `serveTunnelIntegration()`)지만 동작은 동일하므로 우선 유지한다. SDK 메이저 업그레이드 시 대안으로 교체.

### 소스맵
`SENTRY_AUTH_TOKEN`이 있을 때만 업로드(`sourcemaps.upload`), 업로드 여부와 무관하게 클라이언트 소스맵은 빌드 결과물에서 삭제(`sourcemaps.delete: true`).
`disableLogger`의 후속 옵션(`bundleSizeOptimizations.excludeDebugStatements`)은 Next 16.1 + Turbopack에서 "Invalid next.config" 경고를 내서 사용하지 않는다.

## 환경변수

| 이름 | 등록 위치 | 필수 | 값 얻는 곳 |
|------|-----------|------|-----------|
| `NEXT_PUBLIC_SENTRY_DSN` | GitHub Secret (`prd` environment) → CD가 Vercel로 동기화 | 운영 필수 (없으면 Sentry 꺼짐) | Sentry → Project Settings → Client Keys (DSN) |
| `SENTRY_AUTH_TOKEN` | GitHub Secret (`prd`) | 선택 (없으면 소스맵 업로드만 생략) | Sentry → Settings → Auth Tokens (Organization token, `project:releases` 권한) |
| `SENTRY_ORG` | GitHub Variable (`prd`) | 토큰 사용 시 필수 | Sentry 조직 slug (URL `https://<org>.sentry.io`) |
| `SENTRY_PROJECT` | GitHub Variable (`prd`) | 토큰 사용 시 필수 | Sentry 프로젝트 slug |

> `NEXT_PUBLIC_*` 값은 빌드 시점에 번들에 들어가므로, 등록 후 CD를 한 번 다시 돌려야 반영된다(Actions → CD → Run workflow).

## 알림 설정 (Sentry 콘솔, 권장)
- Alerts → Issue Alert: **"A new issue is created"(새 이슈 최초 발생) 시에만** 이메일 알림
- 기본 생성되는 "모든 이벤트/빈도" 알림은 끄거나 삭제 → 메일 폭주 방지

## 무료 한도 관리 (Developer 플랜)
- 에러 이벤트 월 5천 건 수준, 트랜잭션은 10% 샘플링
- Settings → Spike Protection 켜기, 필요 시 Inbound Filters(브라우저 확장·localhost·legacy browser) 활성화
- 한도 초과 시 이벤트만 drop되고 앱 동작에는 영향 없음
