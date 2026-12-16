import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubEvent, scrubHeaders, scrubQueryString, scrubUrl } from '../lib/sentryScrub.ts';

test('request의 cookies를 제거한다', () => {
  const event = scrubEvent({
    request: { url: 'https://example.com/result', cookies: { blue_session: 'secret' } },
  });
  assert.equal(event.request?.cookies, undefined);
  assert.equal(event.request?.url, 'https://example.com/result');
});

test('Cookie·Authorization 헤더는 대소문자와 관계없이 제거한다', () => {
  const event = scrubEvent({
    request: {
      headers: {
        Cookie: 'blue_access_token=abc',
        authorization: 'Bearer abc',
        'Set-Cookie': 'x=1',
        'X-Forwarded-For': '1.2.3.4',
        'user-agent': 'Mozilla/5.0',
      },
    },
  });
  assert.deepEqual(event.request?.headers, { 'user-agent': 'Mozilla/5.0' });
});

test('user는 id만 남기고 email·username·ip_address를 제거한다', () => {
  const event = scrubEvent({
    user: { id: '42', email: 'a@b.com', username: '카카오닉네임', ip_address: '1.2.3.4' },
  });
  assert.deepEqual(event.user, { id: '42' });
});

test('id가 없는 user는 빈 객체가 된다', () => {
  const event = scrubEvent({ user: { username: '카카오닉네임', ip_address: '{{auto}}' } });
  assert.deepEqual(event.user, {});
});

test('request·user가 없는 이벤트는 그대로 둔다', () => {
  const event = { message: 'boom', tags: { a: 'b' } };
  assert.deepEqual(scrubEvent({ ...event }), event);
});

test('scrubHeaders는 원본 객체를 변경하지 않는다', () => {
  const headers = { Cookie: 'x', Accept: 'text/html' };
  const result = scrubHeaders(headers);
  assert.deepEqual(result, { Accept: 'text/html' });
  assert.equal(headers.Cookie, 'x');
});

test('카카오 OAuth 콜백 URL의 code·state 값을 가린다', () => {
  const event = scrubEvent({
    request: {
      url: 'https://example.com/api/auth/kakao/callback?code=abc123&state=xyz#frag',
      query_string: 'code=abc123&state=xyz',
    },
  });
  assert.equal(
    event.request?.url,
    'https://example.com/api/auth/kakao/callback?code=[Filtered]&state=[Filtered]#frag',
  );
  assert.equal(event.request?.query_string, 'code=[Filtered]&state=[Filtered]');
});

test('민감하지 않은 쿼리는 유지한다', () => {
  assert.equal(scrubQueryString('?region=서울&page=2'), '?region=서울&page=2');
  assert.equal(scrubUrl('https://example.com/announcements'), 'https://example.com/announcements');
  assert.equal(scrubQueryString('returnTo=%2Fresult&Access_Token=t'), 'returnTo=%2Fresult&Access_Token=[Filtered]');
});

test('객체 형태 query_string은 제거한다', () => {
  const event = scrubEvent({ request: { query_string: { code: 'abc' } } });
  assert.equal(event.request?.query_string, undefined);
});
