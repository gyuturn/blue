import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DEFAULT_DOCUMENTS } from '../lib/legal/defaultDocuments.ts';

const dir = new URL('../lib/db/migrations/', import.meta.url);
const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

for (const [type, doc] of Object.entries(DEFAULT_DOCUMENTS)) {
  test(`${doc.title}: 기본본이 마이그레이션의 본문·시행일과 같다`, () => {
    const quote = (s: string) => `'${s.replaceAll("'", "''")}'`;
    assert.ok(sql.includes(`${[type, doc.title, doc.effectiveDate, doc.content].map(quote).join(', ')})`));
  });

  test(`${doc.title}: 본문에 적힌 시행일이 effectiveDate와 같다`, () => {
    const [y, m, d] = doc.effectiveDate.split('-').map(Number);
    assert.ok(doc.content.includes(`${y}년 ${m}월 ${d}일부터 시행합니다`));
  });
}

test('처리방침에 수집 거부 버튼 자리가 한 번 있다', () => {
  assert.equal(DEFAULT_DOCUMENTS.privacy.content.split('\n').filter((l) => l === '[[analytics-opt-out]]').length, 1);
});

test('문의처와 서버 위치가 정해진 값으로 적혀 있다 (#252)', () => {
  const { terms, privacy } = DEFAULT_DOCUMENTS;
  for (const doc of [terms, privacy]) {
    assert.ok(doc.content.includes('- 이메일: '));
    assert.ok(!doc.content.includes('정해지는 대로'));
  }
  assert.ok(privacy.content.includes('개인정보 보호책임자: 청약 메이트 운영자'));
  assert.ok(privacy.content.includes('싱가포르 소재 서버'));
  assert.ok(privacy.content.includes('### Supabase, Inc. (싱가포르 리전)'));
});
