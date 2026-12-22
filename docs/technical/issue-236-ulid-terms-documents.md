# #236 사용자 식별자 ULID 전환 + 약관 내용 테이블 관리

## 식별자
- 모든 테이블의 기본 키는 앱이 만드는 ULID(text)다. 세션, `/api/auth/me`, FK, 분석 식별은 `users.id`만 쓴다.
- 카카오 회원번호는 `users.external_user_id`에만 있다. 로그인 upsert, 본인 재확인, 탈퇴에서 카카오 응답과 비교할 때만 읽는다.
- 세션 페이로드 버전을 2로 올려, 카카오 회원번호가 든 예전 세션은 다시 로그인하게 한다.
- `users` 행은 로그인 때만 생긴다. 점수·찜·동의 저장은 FK로 막히므로 탈퇴한 세션이 행을 되살릴 수 없다.

**대가:** 세션에 ULID를 담으려면 로그인할 때 DB가 필요하다. DB 장애 중에는 새 로그인이 실패하고 홈에서 안내한다. 이미 로그인한 세션은 유지된다.

## 약관
- `terms_documents`: 종류(`terms`/`privacy`)와 시행일마다 한 행. 화면은 시행일이 지난 것 중 가장 최근 문서를 보여준다(5분 캐시).
- 본문은 마크다운이다. HTML은 그리지 않는다. `[[analytics-opt-out]]`만 있는 문단은 수집 거부 버튼이 된다.
- 강조(`**`)가 따옴표나 괄호로 끝나고 바로 조사가 오면 마크다운이 강조로 인식하지 않는다. `'**글자**'을`처럼 기호를 밖에 둔다.
- DB를 읽지 못하면 `lib/legal/defaultDocuments.ts`의 기본본을 보여준다. 처리방침은 항상 볼 수 있어야 한다.
- 동의하면 지금 시행 중인 두 문서에 대해 `user_terms_agreements`에 행이 생긴다. 개정돼도 재동의를 강제하지는 않는다.

### 약관을 바꿀 때
이미 동의한 사람이 있으므로 기존 행을 고치지 않는다.
1. `npx drizzle-kit generate --custom --name terms_YYYYMMDD`로 마이그레이션을 만들고 새 시행일의 행을 INSERT한다.
2. `lib/legal/defaultDocuments.ts`를 같은 내용으로 바꾼다. 테스트가 둘을 비교한다.
3. 운영 DB에 INSERT를 실행한다. 시행일을 미래로 두면 그날(한국 시간)부터 보인다.

## 동의 판정
| 상황 | 화면·API 게이트 | 로그인 |
|---|---|---|
| DB에 두 문서 동의 기록 있음 | 통과 | 통과, 쿠키 발급 |
| 이 사용자의 서명 쿠키 있음 | 통과 (DB 안 읽음) | DB로 다시 판단 |
| 기록 없음 | 차단 | `/agree`, 쿠키 삭제 |
| DB 오류 | 쿠키로만 판단 | 로그인 실패 |

## 운영 DB 적용
운영 전이라 기존 테이블을 지우고 새로 만든다. 배포 후 실행한다. 실행 전까지 로그인·저장·탈퇴가 실패한다.
1. 기존 `favorites`, `subscription_scores`, `user_terms_agreements`, `terms_documents`, `users`를 DROP한다.
2. `lib/db/migrations/0000_init.sql`, `0001_seed_terms.sql`을 실행한다.
3. 관리자를 다시 등록한다. 로그인한 뒤 `/api/auth/me`의 `id`로:
```sql
UPDATE users SET role = 'admin' WHERE id = '<ULID>';
```
