# TWA가 주소창 있는 웹 화면으로 열리는 문제 (Digital Asset Links / Play 앱 서명)

> 관련 이슈: #156 (선행: #59 모바일 배포 전략, #122 PWABuilder 패키징, 연관: #155 도메인 통일)

## 배경

### 증상
Play 스토어 비공개 테스트(`com.blue.cheongyak`, 「청약 메이트」)로 설치한 앱을 실행하면 전체 화면 TWA가 아니라 **주소창이 남은 Custom Tab**으로 열린다. 상단에는 「Chrome에서 실행 중」 표시가 뜬다.

테스터 피드백 (2026-12-12):
- on pick: "앱을 열면 위에 vercel.app 주소 막대가 보이는 웹 화면으로 열려요."
- Sua: "열 때 위에 'Chrome에서 실행 중' 알림이 떠서 앱보다는 웹을 보는 느낌이 났어요."

Play Console 경고: "웹 도메인이 앱과 연결되어 있지 않아 딥 링크 1개가 작동하지 않을 수 있음"

TWA는 Chrome이 Digital Asset Links로 "이 웹사이트가 이 앱을 소유자로 인정한다"를 확인했을 때만 주소창을 숨긴다. 확인에 실패하면 같은 화면을 Custom Tab(주소창 있음)으로 보여 준다. 웹 화면 자체는 정상이므로 겉으로는 "웹처럼 열린다"로 보인다.

### 확인한 사실 (2026-12-13)
| 항목 | 값 |
|------|-----|
| `https://cheongyak.kro.kr/.well-known/assetlinks.json` | 200, `application/json`, 패키지 `com.blue.cheongyak`, 지문 1개 `B1:48:9F:A6:…:48:47:BB:A8` |
| `https://blue-snowy.vercel.app/.well-known/assetlinks.json` | 200, 같은 내용(같은 Vercel 배포의 alias) |
| Google Digital Asset Links API(`statements:list`) | 두 호스트 모두 위 문장 1개를 정상으로 읽음. 파싱 오류 없음 |
| `https://cheongyak.kro.kr/manifest.webmanifest` | `display: standalone`, `start_url: /`, `scope: /`, `id: /` |
| 지문이 들어온 커밋 | `8f0af00` (2026-04-29) "assetlinks.json SHA-256 지문 업데이트 (PWABuilder)". Play 업로드 **전**에 PWABuilder가 준 값이다 |
| #122 문서 「이후 작업」 | "Play Console 업로드 후, 앱 서명 키 SHA-256을 반영"이 아직 남아 있음 |
| 저장소의 Android 프로젝트 | 없음. AAB는 PWABuilder로 외부에서 생성 |

## 설계

### 원인 분석

#### (a) Play 앱 서명 키 지문이 assetlinks.json에 없다 (가장 유력)
Play App Signing을 쓰면 개발자가 올린 AAB는 **업로드 키**로 서명되어 있고, Google이 사용자에게 배포할 때 **앱 서명 키**로 다시 서명한다. 테스터 기기에 깔린 앱의 인증서는 앱 서명 키이므로, assetlinks.json에는 앱 서명 키 지문이 있어야 한다.

PWABuilder는 패키징할 때 서명 키(`signing.keystore`)를 만들고, 그 키의 지문이 담긴 `assetlinks.json`을 함께 준다. Play에 올리면 이 키는 **업로드 키**가 된다.

근거:
- 현재 지문 `B1:48:…:BB:A8`은 커밋 `8f0af00`에서 "(PWABuilder)"라는 메시지로 들어왔고, Play 업로드보다 앞선다. 그 뒤로 assetlinks.json을 바꾼 커밋은 없다(#122, #154는 다른 파일만 수정).
- 두 호스트(`cheongyak.kro.kr`, `blue-snowy.vercel.app`)가 똑같은 문장을 내놓고 Google API도 정상으로 읽는다. 그런데 테스터는 `vercel.app` 주소에서도 검증에 실패했다. **호스트와 상관없이 실패한다면 남는 원인은 지문 불일치다.**

저장소에서 확정할 수 없는 것: `B1:48:…`이 업로드 키인지 앱 서명 키인지는 Play Console에서 봐야 한다. 앱 서명 키를 PWABuilder 키로 직접 올렸다면(키 내보내기 업로드) 두 지문이 같을 수도 있다. 그런 경우라면 원인은 (a)가 아니다.

#### (b) TWA 호스트가 `blue-snowy.vercel.app`으로 패키징됨
PWABuilder는 입력한 URL의 호스트를 TWA의 `host`로 쓴다. #122 문서에 `blue-snowy.vercel.app`을 PWABuilder로 점검했다고 되어 있고, 테스터가 본 주소창도 `vercel.app`이다. 따라서 AAB의 호스트는 `blue-snowy.vercel.app`일 가능성이 높다.

하지만 **(b)만으로는 지금 증상이 생기지 않는다.** `blue-snowy.vercel.app`에도 같은 assetlinks.json이 있으므로, 지문이 맞았다면 그 호스트에서 검증에 성공했을 것이다. (b)가 문제가 되는 경우는 다음과 같다:
- #155로 `blue-snowy.vercel.app` → `cheongyak.kro.kr` 리다이렉트를 걸거나 옛 도메인을 내리면, 시작 URL이 다른 오리진으로 넘어가 다시 주소창이 생긴다.
- 로그인 후 콜백이 다른 도메인으로 가면 그 구간에서 주소창이 보인다.
- Play Console 딥 링크 경고는 AAB에 선언된 호스트를 기준으로 뜬다.

결론: **(a)를 먼저 고치면(서버 파일만 수정) 지금 증상은 사라질 것으로 본다. (b)는 도메인 통일(#155) 시점에 새 AAB로 맞춘다.**

참고: 「Chrome에서 실행 중」 안내는 검증에 성공한 TWA에서도 첫 실행 때 한 번 뜰 수 있다(Chrome의 TWA 고지). 이 안내만으로 실패라고 판단하지 말고, **주소창이 보이는지**로 판단한다.

### 판별 주체 구분

| 확인 항목 | 저장소/공개 정보로 판별 | Play Console·기기 확인 필요 |
|-----------|:---:|:---:|
| assetlinks.json 형식, 패키지명, Content-Type | ✅ | |
| 서버가 내놓는 지문 목록(Google API로도 확인) | ✅ | |
| 현재 지문의 출처(PWABuilder가 준 값) | ✅ (커밋 이력) | |
| 그 지문이 업로드 키인지 앱 서명 키인지 | | ✅ 앱 무결성 → 앱 서명 |
| 앱 서명 키 SHA-256 실제 값 | | ✅ 앱 무결성 → 앱 서명 |
| AAB의 `host`, `start_url`(launchUrl), `asset_statements`, `webManifestUrl` | | ✅ PWABuilder zip 또는 설치된 APK |
| 기기의 검증 상태 | | ✅ `adb` |

### TWA 패키징 설정 확인 방법
저장소에 Android 프로젝트가 없으므로 아래 중 하나로 확인한다.

1. **PWABuilder가 준 zip**(가장 쉬움): `twa-manifest.json`이 들어 있다면 `host`, `startUrl`, `webManifestUrl`, `fingerprints`를 확인한다. 같은 zip의 `signing-key-info.txt`에 업로드 키 비밀번호·별칭이, `assetlinks.json`에 업로드 키 지문이 있다.
2. **Play Console**: 테스트 및 출시 → 앱 번들 탐색기 → 해당 버전 → 다운로드 → "서명된 범용 APK"를 받는다.
3. **설치된 기기에서 APK 추출**:
   ```bash
   adb shell pm path com.blue.cheongyak          # base.apk 경로 확인
   adb pull <경로>/base.apk
   # host / launchUrl / asset_statements 확인
   aapt dump xmltree base.apk AndroidManifest.xml | grep -iE "host|DEFAULT_URL|asset_statements"
   aapt dump --values resources base.apk | grep -A2 -E "asset_statements|launchUrl|hostName"
   # 이 APK의 서명 인증서 SHA-256 (= assetlinks.json에 있어야 하는 값)
   apksigner verify --print-certs base.apk | grep SHA-256
   ```
   `apksigner`로 나온 SHA-256이 assetlinks.json에 없으면 (a)가 확정된다.

`asset_statements`는 `https://<host>` 사이트만 가리키고 지문은 담지 않는다. 그래서 **지문 문제는 서버 파일만 고치면 되고, 호스트 문제는 새 AAB가 필요하다.**

### assetlinks.json 형태
한 문장에 업로드 키와 앱 서명 키 지문을 모두 넣는다. 둘 다 두는 이유는 다음과 같다:
- 앱 서명 키: Play 스토어로 설치한 사용자용
- 업로드 키: `adb install`이나 PWABuilder 테스트 APK처럼 업로드 키로 서명된 빌드용

```json
"sha256_cert_fingerprints": [
  "REPLACE_WITH_PLAY_APP_SIGNING_KEY_SHA256",
  "B1:48:9F:A6:47:8B:C2:AC:30:CD:98:E6:34:52:EE:C2:C6:CD:86:A9:0F:A3:CC:DC:2C:5A:BB:92:48:47:BB:A8"
]
```

| 위치 | 들어갈 값 | 어디서 |
|------|-----------|--------|
| 1번째 (`REPLACE_WITH_PLAY_APP_SIGNING_KEY_SHA256`) | **앱 서명 키** 인증서 SHA-256 | Play Console → 앱 무결성 → 앱 서명 → "앱 서명 키 인증서" → SHA-256 인증서 지문 |
| 2번째 (`B1:48:…:BB:A8`) | **업로드 키** 인증서 SHA-256 (현재 값, PWABuilder 생성 키로 추정) | 같은 화면의 "업로드 키 인증서"와 일치하는지 확인 |

- 형식: 대문자 16진수 2자리 × 32개를 `:`로 연결 (`AA:BB:…`, 95자).
- JSON은 주석을 쓸 수 없어서 설명은 이 문서와 `tests/assetlinks.test.ts`에 둔다.
- Play Console 같은 화면에 "Digital Asset Links JSON" 스니펫이 있으면 거기 나온 지문을 그대로 쓰면 된다.
- 업로드 키 칸의 지문이 앱 서명 키와 같다면, 자리표시자를 지우고 하나만 둔다.

**자리표시자를 남긴 채 배포하면 안 된다.** 형식이 틀린 지문이 들어가면 검증기가 문장 전체를 무효로 볼 수 있다. 그러면 지금 업로드 키로 되던 검증까지 깨질 수 있다. `main`에 merge하면 CD가 바로 프로덕션에 배포하므로, merge 전에 반드시 실제 값으로 바꾼다. `npm test`의 `tests/assetlinks.test.ts`가 자리표시자가 남아 있으면 실패하도록 해 두었다(CI는 build·lint만 돌리므로 로컬에서 실행).

### 새 AAB가 필요한 경우 vs 서버 파일만 고치면 되는 경우

| 상황 | 조치 | 새 AAB |
|------|------|:---:|
| 앱 서명 키 지문이 assetlinks.json에 없음 (a) | assetlinks.json에 지문 추가 → 배포 | ❌ |
| 업로드 키가 바뀜(재설정) | assetlinks.json에 새 업로드 키 지문 추가 | ❌ (단, 이후 업로드는 새 키로) |
| TWA 호스트를 `cheongyak.kro.kr`로 바꾸려 함 (b) | 재패키징 | ✅ |
| `start_url`/`launchUrl`, 앱 이름, 아이콘, 테마색 | 재패키징 | ✅ |
| 웹 화면·manifest 내용(웹 쪽 변경) | 웹 배포만 | ❌ |
| 옛 도메인을 내리거나 리다이렉트(#155) | 그 전에 새 호스트로 AAB 교체 | ✅ (먼저) |

### 재패키징 절차 (호스트를 `cheongyak.kro.kr`로 바꿀 때)
1. 처음 패키징할 때 받은 PWABuilder zip의 `signing.keystore`와 `signing-key-info.txt`를 준비한다. **같은 업로드 키로 서명해야 Play가 받는다.** 키를 잃어버렸다면 Play Console → 앱 무결성 → 업로드 키 재설정을 요청한다.
2. PWABuilder에 `https://cheongyak.kro.kr` 입력 → Package For Stores → Android → 옵션:
   - Package ID: `com.blue.cheongyak` (변경 금지)
   - Host: `cheongyak.kro.kr`, Start URL: `/`, Manifest URL: `https://cheongyak.kro.kr/manifest.webmanifest`
   - App version code: 현재 Play에 올라간 값보다 크게
   - Signing key: **Use mine** → 1의 키스토어와 비밀번호·별칭
   - (선택) Fallback behavior: Custom Tabs, Display mode: standalone
3. 받은 zip의 `assetlinks.json` 지문이 이 문서의 업로드 키 지문과 같은지 확인한다. 다르면 키를 잘못 쓴 것이다.
4. Play Console → 비공개 테스트 트랙 → 새 버전 → AAB 업로드 → 검토 및 출시.

Bubblewrap CLI로 직접 빌드한다면 `twa-manifest.json`의 `host`, `startUrl`, `webManifestUrl`을 고치고 `bubblewrap update && bubblewrap build`를 실행한다. 이때도 키스토어는 같은 것을 쓴다.

## 영향 범위
- 바뀌는 파일: `public/.well-known/assetlinks.json`(지문 자리 추가), 이 문서, `tests/assetlinks.test.ts`(형식 검사), #122 문서의 이후 작업 링크.
- 가점 계산·공고·인증·DB 코드는 바뀌지 않는다. `vercel.json`(Content-Type, `max-age=86400`), `app/manifest.ts`도 그대로 둔다.
- `/.well-known/*`는 CDN·Google에서 최대 1일 캐시된다. 지문을 고친 뒤 기기에 반영되기까지 시간이 걸릴 수 있다.

## 이후 작업 (사용자 진행)

### 1. 지문 확인 및 반영
- [ ] Play Console → 앱 무결성 → 앱 서명에서 **앱 서명 키 인증서**와 **업로드 키 인증서**의 SHA-256 확인
- [ ] 업로드 키 SHA-256이 `B1:48:9F:A6:…:48:47:BB:A8`과 같은지 확인. 다르면 2번째 값과 `tests/assetlinks.test.ts`의 `UPLOAD_KEY_SHA256`도 교체
- [ ] `public/.well-known/assetlinks.json`의 `REPLACE_WITH_PLAY_APP_SIGNING_KEY_SHA256`을 앱 서명 키 SHA-256으로 교체
- [ ] `npm test`가 통과하는지 확인(자리표시자·형식 검사)
- [ ] PR merge → CD 배포

### 2. 서버 반영 확인
- [ ] `curl -s https://cheongyak.kro.kr/.well-known/assetlinks.json`에 지문 2개가 보인다
- [ ] Google API가 새 지문을 읽는다(최대 1일 캐시):
  ```
  https://digitalassetlinks.googleapis.com/v1/assetlinks:check?source.web.site=https://blue-snowy.vercel.app&relation=delegate_permission/common.handle_all_urls&target.android_app.package_name=com.blue.cheongyak&target.android_app.certificate.sha256_fingerprint=<앱 서명 키 SHA-256>
  ```
  → `"linked": true`. `source.web.site`는 AAB의 호스트로 바꿔 넣는다(`cheongyak.kro.kr`도 함께 확인).

### 3. 기기 확인 (`adb`)
- [ ] 검증 상태 확인:
  ```bash
  adb shell pm get-app-links com.blue.cheongyak
  ```
  `Domain verification state:` 아래 호스트가 `verified`면 성공. `none`·`1024`·`legacy_failure` 등은 실패 또는 미검증.
- [ ] 다시 검증 요청(Android 12+):
  ```bash
  adb shell pm verify-app-links --re-verify com.blue.cheongyak
  adb shell pm get-app-links com.blue.cheongyak
  ```
- [ ] 바로 반영되지 않으면 기기 캐시 때문일 수 있다. 다음을 한 뒤 다시 확인:
  - 앱 삭제 후 Play 스토어에서 재설치, 또는
  - 설정 → 앱 → Google Play 스토어 → 저장공간 → 데이터 삭제 후 재설치
  - 그래도 주소창이 보이면 Chrome 앱 데이터도 삭제(Chrome이 검증 결과를 따로 캐시함)
- [ ] 앱 실행 시 주소창이 없다(첫 실행 때 「Chrome에서 실행 중」 안내가 한 번 뜨는 것은 정상)
- [ ] 가점 계산 → 공고 → 상세로 이동해도 주소창이 생기지 않는다

### 4. Play Console 확인
- [ ] "웹 도메인이 앱과 연결되어 있지 않아 딥 링크 1개가 작동하지 않을 수 있음" 경고가 사라졌다(재검사까지 시간이 걸릴 수 있음. 앱 번들 탐색기 → 딥 링크 화면에서 확인)
- [ ] 경고가 남아 있다면, 그 화면에 표시된 도메인이 assetlinks.json을 서빙하는 도메인인지 확인

### 5. 해결되지 않으면 (b) 대응
- [ ] 설치된 APK에서 `apksigner`로 인증서 SHA-256을 확인하고 assetlinks.json과 비교(설계 「TWA 패키징 설정 확인 방법」)
- [ ] 호스트가 `blue-snowy.vercel.app`이면 #155 진행 전에 `cheongyak.kro.kr`로 재패키징 → 새 AAB 업로드 → 비공개 테스트 트랙 재배포
- [ ] 테스터 안내문에 "첫 실행 때 'Chrome에서 실행 중' 안내가 한 번 뜰 수 있음"을 추가
