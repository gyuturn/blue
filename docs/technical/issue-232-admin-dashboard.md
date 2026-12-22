# #232 운영 대시보드 `/admin` 설계

## 결정 사항

| 항목 | 결정 | 이유·대가 |
|---|---|---|
| 위치 | 기존 앱 내부 `/admin` | 가장 빠르고 프로젝트가 하나. 메인 앱 전체가 죽으면(잘못된 배포 등) 대시보드도 같이 죽는다 |
| 로그인 | 카카오 로그인 + `users.role = 'admin'` | 카카오 콜백은 DB를 쓰지 않으므로 로그인은 DB 장애와 무관. 권한 확인만 DB를 읽는다 |
| 가동률 | `uptime.yml` 보강 + `uptime-alert` 이슈 구간 | 외부 모니터 없이 계산. GitHub 예약 실행이 불규칙한 한계는 그대로 남는다 |

## 접근 제어

```
/admin 요청
  └ getSession() 없음        → /api/auth/kakao?returnTo=/admin… 로 이동
  └ users 테이블 role 조회
       ├ 'admin'             → 전체 화면
       ├ 행 없음 / 다른 role  → notFound() (관리자 페이지가 있다는 것도 숨긴다)
       └ DB 오류·테이블 없음   → 제한 모드: 공개 정보(헬스체크, 공개 저장소의 GitHub 이슈·배포)만 표시
```

> #236에서 바뀜: 로그인할 때마다 `users`에 행이 생긴다(`role` 기본값 `user`). 기본 키는 ULID다. 아래 테이블 정의는 옛 기록이고, 지금 구조는 `docs/technical/issue-236-ulid-terms-documents.md`를 본다.

- `users` 테이블은 **역할이 필요한 사람만** 행을 가진다. 로그인 흐름에 DB 쓰기를 추가하지 않고, 새 개인정보도 수집하지 않는다.
- 제한 모드는 DB 장애 중에도 장애 상황을 볼 수 있게 하려는 것이다. 보여주는 정보는 이미 공개된 것(`/`, `/api/health/db` 응답, 공개 저장소 이슈·Actions)뿐이다. Sentry·PostHog 데이터는 관리자 확인 없이는 절대 보여주지 않는다.
- `/admin`은 `robots.txt` Disallow + `noindex` 메타.

### 테이블 (Drizzle `lib/db/schema.ts`)

```sql
CREATE TABLE users (
  kakao_id   text PRIMARY KEY,          -- 세션의 user.id (카카오 회원번호)
  role       text NOT NULL DEFAULT 'user',
  created_at timestamptz NOT NULL DEFAULT now()
);
```

적용(사용자 조치, DB 복구 후):

`lib/db/migrations`의 SQL을 #236 문서의 순서대로 실행한다. `drizzle-kit push`는 약관 본문을 넣지 않으므로 쓰지 않는다.

이어서 Supabase SQL Editor에서:

```sql
-- 권한 테이블이므로 Supabase Data API(anon/authenticated)로는 읽고 쓰지 못하게 막는다.
-- 정책 없이 RLS만 켜면 API 접근은 모두 거부되고, 테이블 소유자인 앱(Drizzle) 연결은 그대로 동작한다
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- 관리자 등록 (#236부터)
UPDATE users SET role = 'admin' WHERE id = '<ULID>';
```

ULID는 로그인한 상태에서 `/api/auth/me` 응답의 `id`로 확인한다.

> 배포 순서: 테이블이 없으면(42P01) 관리자도 제한 모드로 보인다 — 공개 정보만 보이므로 안전하지만, 머지 뒤 위 SQL을 실행해야 전체 화면이 열린다.

## 데이터 출처와 캐시

모든 외부 호출은 서버 컴포넌트에서만 한다. 키는 `NEXT_PUBLIC_` 접두사가 없으므로 브라우저 번들에 들어가지 않는다.
섹션마다 `<Suspense>`로 나눠 한 출처가 실패해도 다른 섹션은 그대로 보인다.

| 출처 | 모듈 | 환경변수 (토큰·키는 GitHub `prd` 시크릿에 등록 → `cd.yml`이 Vercel에 **sensitive**로 동기화함) | 캐시 TTL |
|---|---|---|---|
| 헬스체크 | `lib/admin/health.ts` | 없음 (`SITE_URL`) | 15초 |
| GitHub | `lib/admin/github.ts` | `ADMIN_GITHUB_TOKEN` (권장 — 없으면 공개 API 60회/시를 Vercel IP 단위로 나눠 써서 금방 한도에 걸린다. fine-grained, 이 저장소 Issues·Actions 읽기만) | 2분 (토큰 없으면 5분) |
| Sentry | `lib/admin/sentry.ts` | `SENTRY_READ_TOKEN` (필수), `SENTRY_ORG`=gyuturn, `SENTRY_PROJECT`=javascript-nextjs | 2~5분 |
| PostHog | `lib/admin/posthog.ts` | `POSTHOG_PERSONAL_API_KEY` (필수), `POSTHOG_PROJECT_ID`=825459, `POSTHOG_API_HOST`=https://us.posthog.com | 5~60분 |

- 캐시: `lib/admin/cache.ts` 인스턴스 메모리 TTL 캐시. 실패하면 마지막 정상값을 `stale: true`로 돌려준다(카드에 "n분 전 데이터" 표시).
- 결과 형식: `{ ok, data, fetchedAt, stale, error?: { code, message } }`. `code`: `not_configured | unauthorized | rate_limited | timeout | upstream | bad_response`.
- 관리 토큰 3개(`ADMIN_GITHUB_TOKEN`, `SENTRY_READ_TOKEN`, `POSTHOG_PERSONAL_API_KEY`)는 GitHub → Settings → Environments → `prd` 시크릿에만 등록한다. main에 머지하거나 Actions → CD → Run workflow를 실행하면 `cd.yml`의 `sync_env`가 Vercel에 `sensitive`로 동기화한다. Vercel에 직접 넣은 값은 다음 배포 때 GitHub 값으로 덮어쓴다(시크릿이 비어 있으면 건너뛰어 Vercel 값이 남는다).
- `SENTRY_ORG`, `SENTRY_PROJECT`, `POSTHOG_PROJECT_ID`, `POSTHOG_API_HOST`는 비밀이 아니고 코드에 기본값이 있어 동기화하지 않는다. 바꿀 때만 Vercel에 직접 등록한다.
- sensitive 값은 저장 후 다시 볼 수 없고, `vercel pull`은 값 대신 `[SENSITIVE]`라는 문자열을 쓴다. 그래서 **빌드 중에는 서버 전용 값이 없다.** `/admin`은 `force-dynamic`이라 빌드 때 외부 API를 부르지 않고, `lib/db`는 `[SENSITIVE]`를 미설정으로 취급한다(`lib/db/connection.ts`). 빌드 때 실행되는 코드(정적 페이지, 모듈 최상위)가 서버 전용 값의 실제 내용을 요구하지 않게 한다.
- 권장 권한: GitHub fine-grained PAT(이 저장소, Actions·Issues read) / Sentry 토큰(`org:read`, `project:read`, `event:read`, 소스맵 업로드 토큰과 별개) / PostHog 개인 키(프로젝트 825459, `query:read`, `insight:read`, `session_recording:read`).

### 호출 목록

- GitHub: `issues?labels=uptime-alert&state=all`, `actions/workflows/uptime.yml/runs`, `actions/workflows/cd.yml/runs?branch=main`
- Sentry: `projects/{org}/{proj}/issues/?query=is:unresolved&statsPeriod=24h` (`X-Hits`=총 개수), `…/issues/?query=is:unresolved firstSeen:-24h`, `projects/{org}/{proj}/stats/?stat=received&resolution=1h`, `projects/{org}/{proj}/releases/`, `organizations/{org}/issues/{id}/tags/{browser.name|os.name}/`
- PostHog: `POST /api/projects/{id}/query/`(HogQL), `GET /api/projects/{id}/insights/?short_id=CZYc6VuG`, `GET /api/projects/{id}/session_recordings/`

## 가동률 계산 (`lib/admin/uptime.ts`)

- 다운타임 = `uptime-alert` 이슈의 `created_at` ~ `closed_at`(열려 있으면 지금). 재오픈 이력은 반영하지 않는다(근사).
- 감시 시작 = 가장 오래된 `uptime.yml` 실행 시각. 그 이전은 "감시 전"으로 빼고 계산한다.
- 가동률(창) = 1 − (창 ∩ 다운타임) / (창 ∩ 감시 구간).
- 실행 간격: 예약 실행의 간격 중앙값·최대값, 마지막 실행이 6시간을 넘으면 "감시가 멈췄을 수 있어요".

### `uptime.yml` 보강

장애를 감지하면 마지막에 run을 실패로 끝낸다 → **run 결과 = 서비스 상태**. 대시보드 타임라인의 점이 성공(초록)/실패(빨강)로 그대로 표시된다. 이슈 생성·댓글·자동 종료 동작은 그대로다.

## 화면

- `/admin` 운영 현황(PostHog), `/admin/errors` 에러·장애. 헤더에 탭과 열린 장애 수 배지.
- 그래프는 서버에서 그리는 SVG(`components/admin/charts.tsx`). 외부 차트 라이브러리를 쓰지 않는다.
- 60초마다 `router.refresh()`(탭이 숨겨지면 멈춤), 새로고침 버튼.
- 지역 관심도: `region='전체'`(첫 화면 기본값)는 지도에서 빼고 따로 센다.

## 남은 한계

- GitHub 예약 실행 간격(4~6시간)은 GitHub 쪽 문제라 이 변경으로 바뀌지 않는다. 더 촘촘한 감시는 외부 모니터 도입이 필요하다.
- 메모리 캐시는 서버리스 인스턴스마다 따로라 인스턴스가 여럿이면 호출 수가 그만큼 늘어난다(관리자 소수라 영향 작음).
- Sentry `userCount`는 `sendDefaultPii: false`라 0일 수 있다 → 0이면 "—"로 표시.

### 실패 처리
- 외부 호출이 실패하면 1분(TTL이 더 짧으면 TTL) 동안 같은 출처를 다시 부르지 않는다 — 새로고침이 한도를 더 깎지 않게.
- GitHub은 한도 초과도 403으로 준다 → `x-ratelimit-remaining: 0`이면 `rate_limited`로 구분해 보여준다.
