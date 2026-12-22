import test from 'node:test';
import assert from 'node:assert/strict';
import { getActiveTab, shouldHideBottomNav } from '../lib/bottomNav.ts';

test('메인·공고 목록·공고 상세는 공고 탭이 켜진다', () => {
  for (const path of ['/', '/announcements', '/announcements/2026000123']) {
    assert.equal(getActiveTab(path), 'announcements');
  }
});

test('계산기와 결과는 점수 계산 탭, 가이드는 가이드 탭이 켜진다', () => {
  assert.equal(getActiveTab('/calculator'), 'calculator');
  assert.equal(getActiveTab('/result'), 'calculator');
  assert.equal(getActiveTab('/guide'), 'guide');
});

test('탭에 없는 화면은 아무 탭도 켜지 않는다', () => {
  assert.equal(getActiveTab('/privacy'), null);
  assert.equal(getActiveTab('/guidebook'), null);
});

test('운영 대시보드·약관 동의에서는 탭을 숨긴다', () => {
  assert.equal(shouldHideBottomNav('/admin/db', true), true);
  assert.equal(shouldHideBottomNav('/agree', true), true);
});

test('계산기 탭은 로그인했을 때만 숨긴다', () => {
  assert.equal(shouldHideBottomNav('/calculator', true), true);
  assert.equal(shouldHideBottomNav('/calculator', false), false);
  assert.equal(shouldHideBottomNav('/result', true), false);
  assert.equal(shouldHideBottomNav('/', true), false);
});
