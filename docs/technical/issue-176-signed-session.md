# 세션 쿠키 서명 (#176, #139)

## 문제
`blue_session`은 서명 없는 JSON(`{ id, nickname, profileImage }`)이었고 `getSession()`은 `JSON.parse`만 했다.
쿠키의 `id`를 다른 카카오 회원번호로 바꾸면 `/api/scores*`, `/api/favorites*`, 홈(`/`) 등에서 남의 데이터를 읽고 쓸 수 있었다.
또 탈퇴(#136) 후에도 다른 기기에 남은 세션 쿠키(최대 7일)로 데이터가 다시 저장될 수 있었다 (#139).

## 결정 — HMAC-SHA256 서명 쿠키 (이슈의 A안) + 쓰기 API 카카오 재확인 (#139 보완)

### 쿠키 형식
```
blue_session = base64url(JSON 페이로드) "." base64url(HMAC-SHA256(키, base64url 페이로드))
페이로드 = { v: 1, id, nickname, profileImage, exp }   // exp = 발급 시각 + 7일(초), 쿠키 maxAge와 같은 SESSION_MAX_AGE
```
- 구현: `lib/auth/sessionToken.ts` (next/* 의존 없음 → 단위 테스트), `lib/auth/session.ts`가 쿠키 읽기/쓰기에 사용
- Web Crypto(`crypto.subtle`)와 `btoa/atob`만 사용 — Node·Edge 모두 동작. 현재 `getSession()` 호출처는 모두 Node 런타임(Route Handler, Server Component)이고 middleware는 세션 내용을 읽지 않지만, 나중에 Edge에서 써도 바뀌는 것이 없다.
- 서명 비교는 `crypto.subtle.verify('HMAC', …)`에 맡긴다. Node 구현은 OpenSSL `CRYPTO_memcmp` 기반 상수 시간 비교다 (문자열 `===` 비교를 하지 않는다).
- 검증 순서: 조각 2개·base64url 문자·서명 길이(32바이트) → 서명 검증 → JSON 파싱 → 구조(`v`, `id` 비어 있지 않은 문자열 등) → `exp > now`. 하나라도 실패하면 `null`(비로그인).
- 서명 없는 예전 JSON 쿠키는 형식 단계에서 거부 → 배포 후 기존 사용자는 한 번 다시 로그인한다. 예전 쿠키를 지우지는 않지만 다음 로그인 때 덮어쓴다.

### 서명 키 선택 (`resolveSessionSecret`)
| 순서 | 키 | 언제 | 로그 |
|---|---|---|---|
| 1 | `SESSION_SECRET` | 정식. `cd.yml`이 GitHub Secret(prd) → Vercel env로 동기화 | 32자 미만이면 경고 |
| 2 | `HMAC-SHA256(KAKAO_CLIENT_SECRET, "blue_session:signing-key:v1")` | `SESSION_SECRET` 미등록 | 경고(1회) |
| 3 | 개발 전용 고정 키 | `NODE_ENV !== 'production'`이고 1·2 모두 없음 | 경고(1회) |
| — | 없음 → 세션 발급·인정 안 함 (fail closed) | 운영이고 1·2 모두 없음 | 에러 |

**왜 2번 대체 키를 두는가** — 이 PR이 `SESSION_SECRET` 등록 전에 배포돼도 로그인이 깨지지 않게 하기 위해서다.
- `KAKAO_CLIENT_SECRET`은 서버 전용(`NEXT_PUBLIC_` 아님) 비밀값이고, 토큰 교환·갱신에 필수라 운영에 항상 있다(없으면 원래 로그인이 안 된다). 이미 `cd.yml`로 동기화된다.
- 원문을 그대로 서명 키로 쓰지 않고 용도 라벨로 HMAC 파생해 키를 분리한다 (서명값에서 client secret을 역산할 수 없고, 다른 용도의 HMAC과 섞이지 않는다).
- 한계: 이 값은 카카오 콘솔에서도 보이고, 카카오 client secret을 재발급하면 모든 세션이 풀린다. 그래서 대체 키는 과도기용이고 `SESSION_SECRET` 등록을 권장한다(경고 로그로 계속 알림).
- 3번 개발 기본값은 `NODE_ENV=production`(Vercel 운영·프리뷰 모두 해당)에서는 절대 선택되지 않는다.
- 운영에서 키가 하나도 없으면 `setSession()`이 예외 → 카카오 콜백이 `/?login=failed`로 보낸다. 위조 가능한 세션을 만드는 것보다 명확한 실패가 낫다.

키를 바꾸면(대체 키 → `SESSION_SECRET` 등록 포함) 기존 세션은 모두 무효 → 한 번 다시 로그인. 키 회전 시 이전 키 병행 검증은 하지 않는다 (단순함 우선, 영향은 재로그인 1회).

### 흐름별 영향
| 흐름 | 변화 |
|---|---|
| 카카오 콜백 (`app/api/auth/kakao/callback`) | `setSession()`이 서명 토큰을 쓴다. 약관 미동의 → `/agree`, returnTo(#182/#188) 로직 그대로 |
| 약관 동의 (`/api/auth/agree`) | 세션을 읽지 않음 — 변화 없음 |
| middleware 토큰 갱신 | `blue_session`을 읽거나 쓰지 않고 실패 시 삭제만 한다 — 충돌 없음. 갱신·삭제한 쿠키는 Next가 같은 요청의 `cookies()`에 반영한다(`x-middleware-set-cookie`) |
| 로그아웃 / 탈퇴 | 쿠키 삭제만 — 변화 없음. 탈퇴는 기존대로 카카오 회원번호로 재확인 |
| `getSession()` 사용처 | `/api/scores`, `/api/scores/latest`, `/api/favorites`, `/api/favorites/[id]`, `/api/auth/me`, `/api/auth/withdraw`, `app/page.tsx`, `app/withdraw/page.tsx`, `app/result/layout.tsx`, `app/calculator/layout.tsx`, `components/layout/Header.tsx` — 시그니처 동일, 검증 실패 시 `null` |

## #139 — 탈퇴 후 다른 기기 세션
서명만으로는 "탈퇴한 회원의 다른 기기 세션"을 구분할 수 없다(서명은 여전히 유효). 서버 측 세션 저장소·회원 테이블이 없어 DB로 확인할 수도 없다.

**적용한 보완 (저비용)**: 데이터를 새로 만드는 쓰기 API(`POST /api/scores`, `POST /api/favorites`)는 저장 직전에 `blue_access_token`으로 `kapi /v2/user/me`를 호출해 회원번호를 확인한다 (`checkSessionOwner`).
- 탈퇴 시 `unlink`가 그 회원의 모든 토큰을 폐기하므로 다른 기기의 토큰은 카카오가 거부 → 401 (클라이언트는 "로그인 만료" 처리).
- 회원번호 불일치 → 403. access token 없음 → 401.
- 카카오 네트워크 장애 → 통과 (서명으로 본인임은 이미 확인됐다. 가용성 우선).
- middleware가 같은 요청에서 토큰을 갱신했다면 route의 `cookies()`가 새 토큰을 읽는다.
- 비용: 쓰기 요청마다 카카오 API 1회(읽기 요청에는 없음).

**남은 위험**
- 탈퇴 시 카카오 연결 끊기가 실패(`kakaoUnlinked: false`)하면 다른 기기 토큰이 살아 있어 재저장이 가능하다.
- 카카오 장애 중에는 재확인을 건너뛴다.
- 읽기 API(`GET /api/scores/latest` 등)는 재확인하지 않는다 — 탈퇴 직후 데이터는 이미 삭제됐으므로 읽을 것이 없다. 다른 기기 세션은 access token 만료 시점(middleware 갱신 실패 → 쿠키 삭제)에 로그아웃된다.
- 완전한 즉시 폐기는 서버 측 세션 저장소(C안)가 필요하다 — 별도 이슈로 다룬다.

## 테스트
`tests/sessionToken.test.ts` — 정상 서명 통과, id 변조 거부, 서명 1글자 변조 거부, 서명 없는 예전 JSON 거부, 다른 키 거부, 만료 경계(exp-1 통과 / exp 거부), 잘못된 형식 거부, 서명은 맞지만 구조가 틀린 페이로드 거부, 키 선택 순서·운영 fail closed, 대체 키 파생 분리, 쓰기 재확인(카카오 응답 모킹).

## 운영 조치
1. `openssl rand -base64 32`로 키 생성
2. GitHub → Settings → Environments → `prd` → Add secret `SESSION_SECRET`
3. 다음 main 배포(또는 Actions → CD → Run workflow) 때 Vercel env로 동기화됨 → 기존 로그인 1회 풀림
