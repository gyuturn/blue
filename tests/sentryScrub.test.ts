import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubBreadcrumb, scrubEvent, scrubHeaders, scrubQueryString, scrubUrl } from '../lib/sentryScrub.ts';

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
  assert.equal(scrubQueryString('utm_source=kakao&Access_Token=t'), 'utm_source=kakao&Access_Token=[Filtered]');
});

test('객체 형태 query_string은 제거한다', () => {
  const event = scrubEvent({ request: { query_string: { code: 'abc' } } });
  assert.equal(event.request?.query_string, undefined);
});

const RESULT_DATA = encodeURIComponent(JSON.stringify({ birthDate: '1990-03', marriageDate: '2020-05' }));

test('결과 페이지 ?data=(생년월일·혼인일)는 허용 목록 밖이라 가린다', () => {
  const event = scrubEvent({
    request: { url: `https://example.com/result?data=${RESULT_DATA}`, query_string: `data=${RESULT_DATA}` },
  });
  assert.equal(event.request?.url, 'https://example.com/result?data=[Filtered]');
  assert.equal(event.request?.query_string, 'data=[Filtered]');
});

test('breadcrumbs의 navigation·fetch URL과 공공데이터 serviceKey를 가린다', () => {
  const event = scrubEvent({
    breadcrumbs: [
      { category: 'navigation', data: { from: '/calculator', to: `/result?data=${RESULT_DATA}` } },
      { category: 'fetch', data: { url: 'https://apis.data.go.kr/x/getList?serviceKey=SECRET&pageNo=1', 'http.query': '?serviceKey=SECRET' } },
      { category: 'console', message: '왜 안 되지?' },
    ],
  });
  const crumbs = event.breadcrumbs as Array<{ data?: Record<string, string>; message?: string }>;
  assert.equal(crumbs[0].data?.to, '/result?data=[Filtered]');
  assert.equal(crumbs[1].data?.url, 'https://apis.data.go.kr/x/getList?serviceKey=[Filtered]&pageNo=[Filtered]');
  assert.equal(crumbs[1].data?.['http.query'], '?serviceKey=[Filtered]');
  assert.equal(crumbs[2].message, '왜 안 되지?');
  assert.ok(!JSON.stringify(event).includes('SECRET'));
  assert.ok(!JSON.stringify(event).includes('1990'));
});

test('트랜잭션 이름·스팬·trace 컨텍스트의 URL 쿼리를 가린다', () => {
  const event = scrubEvent({
    transaction: `GET /result?data=${RESULT_DATA}`,
    spans: [{ description: 'GET https://apis.data.go.kr/a?serviceKey=SECRET', data: { 'url.full': 'https://apis.data.go.kr/a?serviceKey=SECRET', 'http.target': `/result?data=${RESULT_DATA}` } }],
    contexts: { trace: { data: { 'http.query': `data=${RESULT_DATA}` } } },
  });
  assert.equal(event.transaction, 'GET /result?data=[Filtered]');
  const json = JSON.stringify(event);
  assert.ok(!json.includes('SECRET'));
  assert.ok(!json.includes('1990'));
});

test('beforeBreadcrumb 단계에서도 좌표 쿼리를 가린다', () => {
  const crumb = scrubBreadcrumb({ category: 'fetch', data: { url: '/api/announcements/user-region?x=127.02&y=37.49' } });
  assert.equal((crumb.data as { url: string }).url, '/api/announcements/user-region?x=[Filtered]&y=[Filtered]');
});
