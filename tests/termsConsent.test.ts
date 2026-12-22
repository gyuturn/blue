import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TERMS_VERSION,
  consentToBackfill,
  decideLogin,
  isConsented,
  readConsentCookie,
  signConsent,
  type ConsentCookie,
} from '../lib/auth/termsConsent.ts';
import { importSigningKey, signSessionToken, verifySessionToken } from '../lib/auth/sessionToken.ts';

const key = await importSigningKey({ secret: 'secret-A-0123456789-0123456789-0123', source: 'SESSION_SECRET' });
const consent = { version: '2026-12-22', agreedAt: new Date('2026-12-22T01:02:03.456Z') };
const valid = (pending = false): ConsentCookie => ({ kind: 'valid', consent, pending });
const legacy: ConsentCookie = { kind: 'legacy' };
const none: ConsentCookie = { kind: 'none' };
const found = { ok: true, consent } as const;
const missing = { ok: true, consent: null } as const;
const dbError = { ok: false } as const;

test('동의 쿠키는 서명한 사용자에게만 유효하다', async () => {
  const token = await signConsent('111', consent, true, key);
  assert.deepEqual(await readConsentCookie(token, '111', key), valid(true));
  assert.deepEqual(await readConsentCookie(token, '222', key), none);
  assert.deepEqual(await readConsentCookie(token, '111', null), none);
  assert.ok(!Buffer.from(token.split('.')[0], 'base64url').toString().includes('111'), '쿠키에 회원번호를 담지 않는다');
});

test('예전 쿠키·변조·빈 값 구분', async () => {
  assert.deepEqual(await readConsentCookie('1', '111', key), legacy);
  const [, sig] = (await signConsent('111', consent, false, key)).split('.');
  const forged = Buffer.from(JSON.stringify({ version: 'x', agreedAt: consent.agreedAt, pending: false })).toString('base64url');
  for (const bad of [undefined, '', '0', 'abc', `${forged}.${sig}`]) {
    assert.deepEqual(await readConsentCookie(bad, '111', key), none);
  }
});

test('세션 쿠키와 동의 쿠키는 서로 바꿔 쓸 수 없다', async () => {
  const session = await signSessionToken({ id: '111', nickname: 'a', profileImage: '' }, key);
  assert.deepEqual(await readConsentCookie(session, '111', key), none);
  assert.equal(await verifySessionToken(await signConsent('111', consent, false, key), key), null);
});

test('게이트: 쿠키가 있으면 DB를 읽지 않고, 없으면 DB로 판단한다', async () => {
  const never = async () => assert.fail('DB를 읽으면 안 된다');
  assert.equal(await isConsented(valid(), never), true);
  assert.equal(await isConsented(legacy, never), true);
  assert.equal(await isConsented(none, async () => found), true);
  assert.equal(await isConsented(none, async () => missing), false);
  assert.equal(await isConsented(none, async () => dbError), false);
});

test('로그인: DB 기록이 기준, 기록이 없으면 쿠키를 지우고 다시 동의받는다', () => {
  for (const c of [valid(), legacy, none]) {
    assert.deepEqual(decideLogin(c, found), { agreed: true, cookie: consent });
    assert.deepEqual(decideLogin(c, missing), { agreed: false, cookie: 'clear' });
  }
});

test('로그인: DB 장애면 서명 쿠키로만 판단한다', () => {
  assert.deepEqual(decideLogin(valid(true), dbError), { agreed: true, cookie: 'keep' });
  // 누구의 동의인지 모르는 예전 쿠키는 로그인 때 인정하지 않는다
  assert.deepEqual(decideLogin(legacy, dbError), { agreed: false, cookie: 'clear' });
  assert.deepEqual(decideLogin(none, dbError), { agreed: false, cookie: 'clear' });
});

test('저장 대기 동의는 7일 안에만 DB로 옮긴다', () => {
  const day = 24 * 60 * 60 * 1000;
  const at = consent.agreedAt.getTime();
  assert.deepEqual(consentToBackfill(valid(true), at + 7 * day), consent);
  assert.equal(consentToBackfill(valid(true), at + 7 * day + 1), null);
  assert.equal(consentToBackfill(valid(false), at), null);
  assert.equal(consentToBackfill(legacy, at), null);
});

test('TERMS_VERSION은 약관·처리방침 시행일 중 늦은 날짜와 같다', () => {
  const dates = ['terms', 'privacy'].map((page) => {
    const src = readFileSync(new URL(`../app/${page}/page.tsx`, import.meta.url), 'utf8');
    const m = src.match(/effectiveDate = '(\d+)년 (\d+)월 (\d+)일'/);
    assert.ok(m, page);
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  });
  assert.equal(TERMS_VERSION, dates.sort().at(-1));
});
