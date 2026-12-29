import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstBodyLine, toServiceKeyParam } from '../lib/rtmsError.ts';

test('응답을 한 줄로 줄이고 인증키는 인코딩·디코딩 형태 모두 가린다', () => {
  assert.equal(firstBodyLine('\n  Request Blocked \nline2', 'abcdefgh'), 'Request Blocked line2');
  assert.equal(
    firstBodyLine('<?xml version="1.0"?>\n<r>\n  <returnReasonCode>30</returnReasonCode>\n</r>', 'abcdefgh'),
    '<r> <returnReasonCode>30</returnReasonCode> </r>',
  );
  assert.equal(firstBodyLine('bad ab%2Bcd%3D%3D / ab+cd==', 'ab%2Bcd%3D%3D'), 'bad *** / ***');
  assert.equal(firstBodyLine('bad ab%2Bcd%3D%3D', 'ab+cd==\n'), 'bad ***');
  assert.equal(firstBodyLine('', 'key'), '(빈 응답)');
  assert.equal(firstBodyLine('x'.repeat(1000), 'key').length, 300);
});

test('인증키는 어느 형태로 등록해도 한 번만 인코딩된다', () => {
  assert.equal(toServiceKeyParam('ab%2Bcd%3D%3D'), 'ab%2Bcd%3D%3D');
  assert.equal(toServiceKeyParam(' ab+cd==\n'), 'ab%2Bcd%3D%3D');
  assert.equal(toServiceKeyParam('0123abcdef'), '0123abcdef');
});
