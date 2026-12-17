import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RETURN_TO_MAX_LENGTH,
  agreeHref,
  kakaoLoginHref,
  resolveReturnTo,
  returnToFromReferer,
  sanitizeReturnTo,
} from '../lib/auth/returnTo.ts';

test('내부 경로는 그대로 허용한다', () => {
  assert.equal(sanitizeReturnTo('/'), '/');
  assert.equal(sanitizeReturnTo('/calculator'), '/calculator');
  assert.equal(sanitizeReturnTo('/announcements?region=서울'), '/announcements?region=%EC%84%9C%EC%9A%B8');
  assert.equal(sanitizeReturnTo('/result?data=%7B%22a%22%3A1%7D'), '/result?data=%7B%22a%22%3A1%7D');
});

test('해시는 버리고 경로·쿼리만 남긴다', () => {
  assert.equal(sanitizeReturnTo('/guide#faq'), '/guide');
});

test('빈 값·문자열이 아닌 값은 거부한다', () => {
  assert.equal(sanitizeReturnTo(null), null);
  assert.equal(sanitizeReturnTo(undefined), null);
  assert.equal(sanitizeReturnTo(''), null);
});

test('외부 URL은 거부한다 (오픈 리다이렉트)', () => {
  for (const value of [
    'https://evil.com',
    'http://evil.com/calculator',
    '//evil.com',
    '//evil.com/calculator',
    '///evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    '/\\/evil.com',
    'javascript:alert(1)',
    'evil.com',
    'calculator',
    ' /calculator',
  ]) {
    assert.equal(sanitizeReturnTo(value), null, value);
  }
});

test('백슬래시·제어문자가 들어간 경로는 거부한다', () => {
  for (const value of [
    '/calculator\\..',
    '/\t/evil.com',
    '/\n/evil.com',
    '/\r\n/evil.com',
    '/calc\u0000',
    '/calc\u007f',
  ]) {
    assert.equal(sanitizeReturnTo(value), null, JSON.stringify(value));
  }
});

test('인코딩된 슬래시·백슬래시로 시작하는 경로는 거부한다', () => {
  assert.equal(sanitizeReturnTo('/%2F%2Fevil.com'), null);
  assert.equal(sanitizeReturnTo('/%2fevil.com'), null);
  assert.equal(sanitizeReturnTo('/%5Cevil.com'), null);
});

test('API 경로와 약관 동의 화면은 거부한다', () => {
  for (const value of [
    '/api',
    '/api/auth/kakao',
    '/api/auth/logout',
    '/API/auth/kakao',
    '/calculator/../api/auth/logout',
    '/agree',
    '/agree?x=1',
  ]) {
    assert.equal(sanitizeReturnTo(value), null, value);
  }
  // /api로 시작하지만 다른 경로는 허용
  assert.equal(sanitizeReturnTo('/apis'), '/apis');
});

test('점 세그먼트는 정규화한다', () => {
  assert.equal(sanitizeReturnTo('/a/../calculator'), '/calculator');
  assert.equal(sanitizeReturnTo('/../../calculator'), '/calculator');
});

test('너무 긴 경로는 쿼리를 버리고 pathname만 남긴다', () => {
  const longQuery = '/result?data=' + 'a'.repeat(RETURN_TO_MAX_LENGTH);
  assert.equal(sanitizeReturnTo(longQuery), '/result');
  const longPath = '/' + 'a'.repeat(RETURN_TO_MAX_LENGTH + 1);
  assert.equal(sanitizeReturnTo(longPath), null);
});

test('resolveReturnTo는 거부된 값을 홈으로 바꾼다', () => {
  assert.equal(resolveReturnTo('https://evil.com'), '/');
  assert.equal(resolveReturnTo(null), '/');
  assert.equal(resolveReturnTo('/calculator'), '/calculator');
  assert.equal(resolveReturnTo('//evil.com', '/announcements'), '/announcements');
});

test('Referer는 같은 origin일 때만 쓴다', () => {
  const origin = 'https://blue.example';
  assert.equal(returnToFromReferer('https://blue.example/calculator', origin), '/calculator');
  assert.equal(returnToFromReferer('https://blue.example/result?data=1', origin), '/result?data=1');
  assert.equal(returnToFromReferer('https://evil.com/calculator', origin), null);
  assert.equal(returnToFromReferer('http://blue.example/calculator', origin), null);
  assert.equal(returnToFromReferer('https://blue.example.evil.com/calculator', origin), null);
  assert.equal(returnToFromReferer('https://blue.example/api/auth/kakao', origin), null);
  assert.equal(returnToFromReferer('not a url', origin), null);
  assert.equal(returnToFromReferer(null, origin), null);
});

test('kakaoLoginHref는 검증된 경로만 인코딩해 붙인다', () => {
  assert.equal(kakaoLoginHref('/calculator'), '/api/auth/kakao?returnTo=%2Fcalculator');
  assert.equal(kakaoLoginHref('/result?a=1&b=2'), '/api/auth/kakao?returnTo=%2Fresult%3Fa%3D1%26b%3D2');
  assert.equal(kakaoLoginHref('//evil.com'), '/api/auth/kakao');
  assert.equal(kakaoLoginHref(null), '/api/auth/kakao');
});

test('인코딩·구분자로 감싼 /api, /agree도 거부한다', () => {
  for (const v of ['/%61pi/x', '/%61gree', '/agree;x', '/agree%2f', '/AGREE', '/api;x', '/%E0%A4%A']) {
    assert.equal(sanitizeReturnTo(v), null, v);
  }
  // 이름만 비슷한 화면은 허용한다
  assert.equal(sanitizeReturnTo('/agreement'), '/agreement');
  assert.equal(sanitizeReturnTo('/apis'), '/apis');
});

test('동의 화면 주소에 복귀 경로를 붙인다', () => {
  assert.equal(agreeHref('/calculator'), '/agree?returnTo=%2Fcalculator');
  assert.equal(agreeHref('/announcements?region=x'), '/agree?returnTo=%2Fannouncements%3Fregion%3Dx');
  assert.equal(agreeHref('//evil.com'), '/agree');
  assert.equal(agreeHref(null), '/agree');
});
