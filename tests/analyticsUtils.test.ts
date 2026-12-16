import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPostHogHosts, hashUserId, sanitizeProperties, sanitizeUrl, toScoreRange } from '../lib/analyticsUtils.ts';

test('점수는 10점 구간으로 바꾼다 (경계값)', () => {
  assert.equal(toScoreRange(0), '0-9');
  assert.equal(toScoreRange(9), '0-9');
  assert.equal(toScoreRange(10), '10-19');
  assert.equal(toScoreRange(45), '40-49');
  assert.equal(toScoreRange(79), '70-79');
  assert.equal(toScoreRange(80), '80-84');
  assert.equal(toScoreRange(84), '80-84');
});

test('범위를 벗어나거나 숫자가 아닌 점수도 구간 안으로 넣는다', () => {
  assert.equal(toScoreRange(-3), '0-9');
  assert.equal(toScoreRange(100), '80-84');
  assert.equal(toScoreRange(Number.NaN), '0-9');
  assert.equal(toScoreRange(19.9), '10-19');
});

test('수집 호스트에서 US/EU 호스트를 맞춘다', () => {
  assert.equal(getPostHogHosts(undefined).api, 'https://us.i.posthog.com');
  assert.equal(getPostHogHosts('https://us.i.posthog.com').assets, 'https://us-assets.i.posthog.com');
  assert.equal(getPostHogHosts('https://us.i.posthog.com').ui, 'https://us.posthog.com');
  assert.equal(getPostHogHosts('https://eu.i.posthog.com').api, 'https://eu.i.posthog.com');
  assert.equal(getPostHogHosts('https://eu.i.posthog.com').assets, 'https://eu-assets.i.posthog.com');
  assert.equal(getPostHogHosts('https://eu.i.posthog.com').ui, 'https://eu.posthog.com');
});

test('URL에서 계산 입력값(data)은 지우고 허용한 쿼리만 남긴다', () => {
  const data = encodeURIComponent(JSON.stringify({ birthDate: '1990-01' }));
  assert.equal(sanitizeUrl(`https://a.com/result?data=${data}`), 'https://a.com/result');
  assert.equal(
    sanitizeUrl(`https://a.com/result?data=${data}&from=saved&utm_source=kakao#x`),
    'https://a.com/result?from=saved&utm_source=kakao',
  );
  assert.equal(sanitizeUrl('/result?data=1'), '/result');
});

test('속성 정리 — URL 키 정리, $ip 제거, 나머지는 유지', () => {
  const out = sanitizeProperties({
    $current_url: 'https://a.com/result?data=secret',
    $referrer: '$direct',
    $ip: '1.2.3.4',
    step: 'home',
  });
  assert.deepEqual(out, { $current_url: 'https://a.com/result', $referrer: '$direct', step: 'home' });
  assert.equal(sanitizeProperties(undefined), undefined);
});

test('사용자 id는 원문이 드러나지 않는 고정 해시로 바꾼다', async () => {
  const a = await hashUserId('1234567890');
  const b = await hashUserId('1234567890');
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.ok(!a.includes('1234567890'));
  assert.notEqual(a, await hashUserId('1234567891'));
});
