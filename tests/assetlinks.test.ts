// public/.well-known/assetlinks.json 검사 (#156)
// JSON은 주석을 쓸 수 없어서 각 지문 자리의 의미를 여기와
// docs/technical/issue-156-twa-assetlinks-play-signing.md 에 적어 둔다.
//
// sha256_cert_fingerprints (2026-12-17 Play Console 앱 서명 화면의 인증서로 확인)
//   [0] Play 앱 서명 키 SHA-256: Play Console → 앱 무결성 → 앱 서명 → "앱 서명 키 인증서"
//       (Play 스토어로 설치한 앱은 이 키로 다시 서명된다)
//   [1] 업로드 키 SHA-256: 같은 화면의 "업로드 키 인증서"
//       (adb install 등 업로드 키로 서명된 빌드용)
//
// 예전 값 B1:48:9F:A6:…:48:47:BB:A8(커밋 8f0af00, PWABuilder 키스토어)은
// 업로드 키도 앱 서명 키도 아니어서 뺐다. Play 배포 APK에 그 인증서가 없다.
//
// 자리표시자가 남아 있으면 마지막 테스트가 실패한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PLACEHOLDER = 'REPLACE_WITH_PLAY_APP_SIGNING_KEY_SHA256';
const PLAY_APP_SIGNING_KEY_SHA256 =
  'BA:62:47:3A:0E:F8:86:AD:AF:CC:60:64:5A:4D:20:0D:6E:AD:EE:DF:45:49:83:28:55:A5:92:1D:87:93:E2:A9';
const UPLOAD_KEY_SHA256 =
  '32:5E:BB:72:89:B6:C3:F6:B4:AF:95:02:8A:E6:33:02:E4:B9:63:CB:37:7B:0E:4D:2C:F6:F5:E9:69:10:70:BF';
const SHA256_FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

type Statement = {
  relation: string[];
  target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] };
};

const statements: Statement[] = JSON.parse(
  readFileSync(new URL('../public/.well-known/assetlinks.json', import.meta.url), 'utf8'),
);
const app = statements.find((s) => s.target?.package_name === 'com.blue.cheongyak');
const fingerprints = app?.target.sha256_cert_fingerprints ?? [];

test('com.blue.cheongyak 앱에 handle_all_urls 권한을 위임한다', () => {
  assert.ok(app);
  assert.equal(app.target.namespace, 'android_app');
  assert.deepEqual(app.relation, ['delegate_permission/common.handle_all_urls']);
});

test('Play 앱 서명 키 지문을 포함한다', () => {
  assert.ok(fingerprints.includes(PLAY_APP_SIGNING_KEY_SHA256));
});

test('업로드 키 지문을 포함한다', () => {
  assert.ok(fingerprints.includes(UPLOAD_KEY_SHA256));
});

test('지문이 중복되지 않는다', () => {
  assert.equal(new Set(fingerprints).size, fingerprints.length);
});

test('배포 전: 모든 지문이 SHA-256 형식이다 (앱 서명 키 자리표시자가 남아 있으면 실패)', () => {
  assert.ok(
    !fingerprints.includes(PLACEHOLDER),
    `${PLACEHOLDER} 를 Play Console 앱 서명 키 SHA-256으로 바꾸세요`,
  );
  for (const fp of fingerprints) assert.match(fp, SHA256_FINGERPRINT);
});
