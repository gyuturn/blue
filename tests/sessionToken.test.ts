import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_MAX_AGE,
  checkSessionOwner,
  describeSecretProblem,
  importSigningKey,
  resolveSessionSecret,
  signSessionToken,
  verifySessionToken,
} from '../lib/auth/sessionToken.ts';

const USER = { id: '01JFQ4T0ZK3V7M8N9P2R5S6T7V', nickname: '청약러', profileImage: 'http://k.kakaocdn.net/dn/abc/img.jpg' };
const NOW = 1_800_000_000;

const keyA = () => importSigningKey({ secret: 'secret-A-0123456789-0123456789-0123', source: 'SESSION_SECRET' });
const keyB = () => importSigningKey({ secret: 'secret-B-0123456789-0123456789-0123', source: 'SESSION_SECRET' });

function b64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

test('정상 서명 쿠키는 통과하고 사용자 정보만 돌려준다', async () => {
  const key = await keyA();
  const token = await signSessionToken(USER, key, NOW);
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(await verifySessionToken(token, key, NOW + 60), USER);
});

test('페이로드의 id를 바꾸면 거부한다', async () => {
  const key = await keyA();
  const token = await signSessionToken(USER, key, NOW);
  const [body, sig] = token.split('.');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  payload.id = '9999999999';
  const forged = `${b64urlJson(payload)}.${sig}`;
  assert.equal(await verifySessionToken(forged, key, NOW), null);
});

test('서명 한 글자만 바꿔도 거부한다', async () => {
  const key = await keyA();
  const token = await signSessionToken(USER, key, NOW);
  const last = token.at(-1) === 'A' ? 'B' : 'A';
  assert.equal(await verifySessionToken(token.slice(0, -1) + last, key, NOW), null);
});

test('서명 없는 예전 JSON 쿠키는 거부한다', async () => {
  const key = await keyA();
  assert.equal(await verifySessionToken(JSON.stringify(USER), key, NOW), null);
  assert.equal(await verifySessionToken(JSON.stringify({ id: '1', nickname: 'a', profileImage: '' }), key, NOW), null);
  // 페이로드만 있고 서명 조각이 없는 경우
  assert.equal(await verifySessionToken(b64urlJson({ v: 2, ...USER, exp: NOW + 100 }), key, NOW), null);
});

test('다른 키로 서명한 쿠키는 거부한다', async () => {
  const token = await signSessionToken(USER, await keyB(), NOW);
  assert.equal(await verifySessionToken(token, await keyA(), NOW), null);
});

test('만료(exp)가 지난 쿠키는 거부한다 — exp는 쿠키 maxAge와 같다', async () => {
  const key = await keyA();
  const token = await signSessionToken(USER, key, NOW);
  assert.deepEqual(await verifySessionToken(token, key, NOW + SESSION_MAX_AGE - 1), USER);
  assert.equal(await verifySessionToken(token, key, NOW + SESSION_MAX_AGE), null);
  assert.equal(await verifySessionToken(token, key, NOW + SESSION_MAX_AGE + 3600), null);
});

test('잘못된 형식은 예외 없이 거부한다', async () => {
  const key = await keyA();
  const token = await signSessionToken(USER, key, NOW);
  const [, sig] = token.split('.');
  for (const bad of [
    undefined,
    null,
    '',
    '.',
    'abc',
    'a.b.c',
    `${token}.extra`,
    'not base64!.sig',
    `${token.split('.')[0]}.%%%`,
    `${token.split('.')[0]}.${sig.slice(0, 10)}`, // 길이가 틀린 서명
    'x'.repeat(5000),
  ]) {
    assert.equal(await verifySessionToken(bad as string, key, NOW), null, String(bad).slice(0, 40));
  }
});

test('서명은 맞아도 페이로드 구조가 틀리면 거부한다', async () => {
  const key = await keyA();
  const sign = async (payload: unknown) => {
    const body = b64urlJson(payload);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
    return `${body}.${Buffer.from(sig).toString('base64url')}`;
  };
  assert.deepEqual(await verifySessionToken(await sign({ v: 2, ...USER, exp: NOW + 10 }), key, NOW), USER);
  assert.equal(await verifySessionToken(await sign({ v: 2, ...USER }), key, NOW), null); // exp 없음
  assert.equal(await verifySessionToken(await sign({ v: 1, ...USER, exp: NOW + 10 }), key, NOW), null);
  assert.equal(await verifySessionToken(await sign({ v: 2, ...USER, id: '', exp: NOW + 10 }), key, NOW), null);
  assert.equal(await verifySessionToken(await sign({ v: 2, ...USER, id: 123, exp: NOW + 10 }), key, NOW), null);
  assert.equal(await verifySessionToken(await sign([1, 2]), key, NOW), null);
  assert.equal(await verifySessionToken(await sign('str'), key, NOW), null);
});

test('서명 키 선택: SESSION_SECRET → KAKAO_CLIENT_SECRET → 개발 기본값, 운영에서 둘 다 없으면 null', () => {
  assert.deepEqual(resolveSessionSecret({ SESSION_SECRET: ' s ', KAKAO_CLIENT_SECRET: 'k', NODE_ENV: 'production' }), {
    secret: 's',
    source: 'SESSION_SECRET',
  });
  assert.deepEqual(resolveSessionSecret({ SESSION_SECRET: '', KAKAO_CLIENT_SECRET: 'k', NODE_ENV: 'production' }), {
    secret: 'k',
    source: 'KAKAO_CLIENT_SECRET',
  });
  assert.equal(resolveSessionSecret({ NODE_ENV: 'development' })?.source, 'dev-default');
  assert.equal(resolveSessionSecret({ NODE_ENV: 'test' })?.source, 'dev-default');
  assert.equal(resolveSessionSecret({ NODE_ENV: 'production' }), null);
  assert.equal(resolveSessionSecret({ SESSION_SECRET: '   ', NODE_ENV: 'production' }), null);
});

test('키 문제 안내: 대체 키·짧은 키·키 없음은 경고, 정상 키는 없음', () => {
  assert.equal(describeSecretProblem({ secret: 'x'.repeat(44), source: 'SESSION_SECRET' }), null);
  assert.match(describeSecretProblem({ secret: 'short', source: 'SESSION_SECRET' }) ?? '', /짧습니다/);
  assert.match(describeSecretProblem({ secret: 'k', source: 'KAKAO_CLIENT_SECRET' }) ?? '', /SESSION_SECRET을 등록/);
  assert.ok(describeSecretProblem(null));
});

test('KAKAO_CLIENT_SECRET 대체 키는 원문을 그대로 쓰지 않는다 (같은 문자열의 SESSION_SECRET과 다른 서명)', async () => {
  const derived = await importSigningKey({ secret: 'same-value', source: 'KAKAO_CLIENT_SECRET' });
  const direct = await importSigningKey({ secret: 'same-value', source: 'SESSION_SECRET' });
  const token = await signSessionToken(USER, derived, NOW);
  assert.deepEqual(await verifySessionToken(token, derived, NOW), USER);
  assert.equal(await verifySessionToken(token, direct, NOW), null);
});

test('쓰기 요청 본인 확인 (#139) — 카카오 응답을 모킹한다', async () => {
  const ok = (id: string) => async () => ({ ok: true as const, id });
  const fail = (kind: 'network' | 'api') => async () => ({ ok: false as const, kind });
  assert.equal(await checkSessionOwner('1', 'tok', ok('1')), 'ok');
  assert.equal(await checkSessionOwner('1', 'tok', ok('2')), 'mismatch');
  // 탈퇴(연결 끊기)로 토큰이 폐기되면 카카오가 401 → 다시 로그인
  assert.equal(await checkSessionOwner('1', 'tok', fail('api')), 'reauth');
  // 카카오 장애는 서명된 세션을 믿고 통과
  assert.equal(await checkSessionOwner('1', 'tok', fail('network')), 'ok');
  let called = false;
  assert.equal(
    await checkSessionOwner('1', undefined, async () => {
      called = true;
      return { ok: true as const, id: '1' };
    }),
    'reauth',
  );
  assert.equal(called, false);
});
