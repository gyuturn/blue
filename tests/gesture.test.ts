import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSample, releaseVelocity, rubberBand, shouldDismiss, type GestureSample } from '../lib/gesture.ts';

test('rubberBand: 당길수록 저항이 커지고 한계를 넘지 않는다', () => {
  assert.equal(rubberBand(0, 600), 0);
  const a = rubberBand(-50, 600);
  const b = rubberBand(-100, 600);
  assert.ok(a < 0 && a > -50);
  assert.ok(b < a && b > a * 2);
  assert.ok(rubberBand(-100000, 600) > -600);
  assert.equal(rubberBand(-50, 0), 0);
});

test('releaseVelocity: 최근 움직임의 속도를 구한다', () => {
  let samples: GestureSample[] = [];
  for (let i = 0; i <= 10; i++) samples = addSample(samples, { y: i * 10, t: i * 10 });
  assert.equal(releaseVelocity(samples, 100), 1000);
});

test('releaseVelocity: 멈췄다가 떼면 0이다', () => {
  const samples = [{ y: 0, t: 0 }, { y: 100, t: 50 }];
  assert.equal(releaseVelocity(samples, 300), 0);
  assert.equal(releaseVelocity([], 0), 0);
  assert.equal(releaseVelocity([{ y: 0, t: 0 }, { y: 9, t: 0 }], 0), 0);
});

test('addSample: 오래된 기록은 버린다', () => {
  assert.deepEqual(addSample([{ y: 0, t: 0 }], { y: 5, t: 500 }), [{ y: 5, t: 500 }]);
});

test('shouldDismiss: 거리와 튕긴 방향으로 판정한다', () => {
  assert.equal(shouldDismiss(50, 0, 600), false);
  assert.equal(shouldDismiss(300, 0, 600), true);
  assert.equal(shouldDismiss(30, 900, 600), true, '조금 끌어도 아래로 튕기면 닫힌다');
  assert.equal(shouldDismiss(400, -900, 600), false, '많이 끌었어도 위로 튕기면 돌아온다');
  assert.equal(shouldDismiss(0, 900, 600), false);
  assert.equal(shouldDismiss(-20, 900, 600), false);
});
