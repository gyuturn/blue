# #168 가동 모니터링 + 장애 대응 런북

## 구성

| 항목 | 내용 |
|---|---|
| 감시 방식 | GitHub Actions 스케줄 (`.github/workflows/uptime.yml`) |
| 주기 | 10분 (GitHub 사정으로 수 분 지연되거나 가끔 건너뛸 수 있음) |
| 확인 대상 | `/` (HTTP 200), `/api/health/db` (HTTP 200 + `"ok":true`, DB 연결 포함) |
| 판정 | 대상별로 20초 간격 최대 3번 시도, 모두 실패하면 장애 |
| 알림 | `uptime-alert` 라벨 GitHub 이슈 생성 → 저장소 Watch 설정에 따라 메일·GitHub 앱 푸시 |
| 중복 방지 | 열린 장애 이슈가 있으면 새로 만들지 않고 댓글만 추가 |
| 복구 | 다음 확인에서 정상이면 복구 댓글을 달고 자동 close. 6시간 안에 다시 실패하면 새 이슈 대신 그 이슈를 다시 연다 |
| 비용 | 0원 (공개 저장소는 GitHub Actions 표준 러너 무료) |

UptimeRobot 대신 이 방식을 고른 이유: UptimeRobot 무료 플랜은 비상업적 용도 제한이 있어 광고 수익화 이후 쓰기 어렵다. 외부 가입·약관 의존이 없는 방법을 택했다.

부수 효과: 10분마다 DB에 요청이 가므로 Supabase 무료 플랜의 비활성 일시정지(7일 미사용)를 막아준다.

## 설정

| 이름 | 종류 | 필수 | 설명 |
|---|---|---|---|
| `HEALTHCHECK_BASE_URL` | GitHub 저장소 Variable | 선택 | 확인할 운영 주소. 없으면 `https://blue-snowy.vercel.app`. 도메인을 바꾸면 여기만 갱신 |

알림을 받으려면 저장소를 Watch(최소 "Issues")하고, GitHub 앱 알림을 켜 둔다.

수동 실행: Actions → Uptime → Run workflow.

## 주의

- **스케줄(`schedule`)과 수동 실행(Run workflow)은 저장소 기본 브랜치에 있는 워크플로우 파일만 동작한다.** 기본 브랜치가 `main`이 아니면 `uptime.yml`이 main에 있어도 한 번도 실행되지 않고, Actions 탭 목록에도 Uptime이 나타나지 않는다(API 수동 실행도 404). Settings → General → Default branch가 `main`인지 확인한다.
  - 확인: `gh api repos/gyuturn/blue --jq .default_branch` → `main`, `gh api repos/gyuturn/blue/actions/workflows --jq '.workflows[].path'`에 `uptime.yml`이 있어야 한다.
- **공개 저장소에서 60일 동안 커밋 등 활동이 없으면 GitHub가 스케줄 워크플로우를 자동으로 끈다.** 개발이 멈춘 기간이 길어지면 Actions 탭에서 Uptime 워크플로우가 꺼지지 않았는지 주기적으로 확인하고, 꺼졌으면 다시 켠다.
- 스케줄 실행은 최소 5분 간격이고 정시 근처에는 지연이 잦다. 더 촘촘한 감시가 필요해지면 Better Stack 무료 플랜 등을 검토한다.

## 장애 대응 순서

알림(이슈)을 받으면 아래 순서로 확인한다.

1. **이슈 본문의 실패 항목 확인**
   - `/`만 실패 → 앱 전체 장애 (배포·Vercel 문제). 2번으로
   - `/api/health/db`만 실패 → DB 문제. 응답의 `code`로 아래 표를 본다
   - 둘 다 실패 → Vercel 또는 네트워크 문제. 2번으로
2. **Vercel**: 대시보드 Deployments에서 마지막 배포가 Ready인지, 직전에 배포가 있었는지 확인. 배포 직후라면 이전 배포로 Promote(롤백)
3. **GitHub Actions CD**: `cd.yml` 최근 실행이 실패했는지 확인 (deploy-checker가 만든 `deploy-failure` 이슈도 확인)
4. **Supabase**: 대시보드에서 프로젝트가 Paused인지, status.supabase.com에 장애 공지가 있는지 확인
5. **Sentry**(#166 연동 후): 같은 시각에 새로 생긴 에러가 있는지 확인
6. 원인을 고치면 Actions → Uptime → Run workflow로 바로 재확인. 정상이면 이슈가 자동으로 닫힌다

### `/api/health/db` 오류 코드별 조치

| code | 의미 | 조치 |
|---|---|---|
| `missing_url` | `DATABASE_URL` 미설정 | GitHub Secret `DATABASE_URL` 확인 후 CD 재실행 (Actions → CD → Run workflow) |
| `XX000` | pooler가 프로젝트를 못 찾음 | Supabase 프로젝트 일시정지 여부 확인 → Restore. URL 사용자명이 `postgres.<프로젝트ref>`인지 확인 |
| `CONNECT_TIMEOUT`, `ECONNREFUSED`, `ETIMEDOUT` | DB 접속 불가 | Supabase 프로젝트 일시정지 여부, Supabase 장애 공지 확인 |
| `ENOTFOUND`, `ENETUNREACH`, `EHOSTUNREACH` | 직접 연결(IPv6) 주소 사용 | Supabase Connect → Transaction pooler(6543) URL로 교체 |
| `28P01` | 비밀번호 불일치 | DB 비밀번호 재설정 후 `DATABASE_URL` 갱신 |
| `42703` | 컬럼 없음 (옛 스키마) | `docs/technical/issue-236-ulid-terms-documents.md`의 운영 DB 적용 |
| `missing_terms` | 약관 본문 없음 | `lib/db/migrations`의 약관 INSERT 실행 |
| `42P01` | 테이블 없음 | `lib/db/migrations`의 SQL을 번호 순서대로 실행 (빈 DB 기준) |
| 그 외 | 알 수 없음 | Vercel 로그에서 `[db]` 줄 확인 |

오류 코드와 안내 문구의 원본은 `lib/dbHealth.ts`.
