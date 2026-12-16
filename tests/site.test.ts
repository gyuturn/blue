import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSiteUrl, PUBLIC_PATHS, DISALLOWED_PATHS } from '../lib/site.ts';

test('환경변수가 없거나 비어 있으면 기본 운영 주소를 쓴다', () => {
  assert.equal(normalizeSiteUrl(undefined), 'https://blue-snowy.vercel.app');
  assert.equal(normalizeSiteUrl('  '), 'https://blue-snowy.vercel.app');
});

test('끝 슬래시를 제거해 sitemap 주소가 //로 겹치지 않게 한다', () => {
  assert.equal(normalizeSiteUrl('https://cheongyak.kro.kr/'), 'https://cheongyak.kro.kr');
  assert.equal(normalizeSiteUrl('https://cheongyak.kro.kr'), 'https://cheongyak.kro.kr');
});

test('공개 페이지와 크롤링 제외 경로가 겹치지 않는다', () => {
  for (const path of PUBLIC_PATHS) {
    assert.ok(!DISALLOWED_PATHS.some((d) => path.startsWith(d)), path);
  }
});
