import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signTermsCookie, verifyTermsCookie } from '../lib/auth/termsCookie.ts';
import { checkSessionOwner, importSigningKey, signSessionToken, verifySessionToken } from '../lib/auth/sessionToken.ts';

const key = await importSigningKey({ secret: 'secret-A-0123456789-0123456789-0123', source: 'SESSION_SECRET' });

test('동의 쿠키는 서명한 사용자에게만 유효하다', async () => {
  const token = await signTermsCookie('A', key);
  assert.equal(await verifyTermsCookie(token, 'A', key), true);
  assert.equal(await verifyTermsCookie(token, 'B', key), false);
  assert.equal(await verifyTermsCookie(token, 'A', null), false);
  for (const bad of [undefined, '', '1', 'abc']) assert.equal(await verifyTermsCookie(bad, 'A', key), false);
});

test('세션 쿠키와 동의 쿠키는 서로 바꿔 쓸 수 없다', async () => {
  const session = await signSessionToken({ id: 'A', nickname: 'a', profileImage: '' }, key);
  assert.equal(await verifyTermsCookie(session, 'A', key), false);
  assert.equal(await verifySessionToken(await signTermsCookie('A', key), key), null);
});

test('탈퇴해 사용자 행이 없으면 카카오를 부르지 않고 다시 로그인하게 한다', async () => {
  assert.equal(await checkSessionOwner(null, 'token', async () => assert.fail('호출하면 안 된다')), 'reauth');
});
