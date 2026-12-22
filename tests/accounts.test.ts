import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/pg-proxy';
import {
  agreeToCurrentTerms,
  deleteUser,
  findCurrentDocument,
  findExternalUserId,
  hasRequiredAgreements,
  kstToday,
  loginUser,
} from '../lib/db/accounts.ts';

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

// 실제 DB 없이 나가는 SQL을 기록하고, 정해 둔 결과를 차례로 돌려준다
function fakeDb(...results: unknown[][][]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db = drizzle(async (sql, params) => {
    calls.push({ sql, params });
    return { rows: results.shift() ?? [] };
  });
  return { db: db as never, calls };
}

const doc = (id: string, type: string) => [id, type, '제목', '본문', '2026-12-22', '2026-12-22T00:00:00Z'];

test('로그인: 새 ULID로 넣고, 이미 있으면 last_login_at만 바꾸고 기존 id를 돌려준다', async () => {
  const { db, calls } = fakeDb([['EXISTING']]);
  assert.equal(await loginUser(db, '111', new Date('2026-12-22T00:00:00Z')), 'EXISTING');
  const [, update] = calls[0].sql.split('on conflict');
  assert.match(update, /\("external_user_id"\) do update set "last_login_at" = \$\d+ returning "id"$/);
  assert.match(String(calls[0].params[0]), ULID);
  assert.equal(calls[0].params[1], '111');
});

test('탈퇴한 사용자의 카카오 회원번호는 null', async () => {
  assert.equal(await findExternalUserId(fakeDb([]).db, 'U'), null);
  assert.equal(await findExternalUserId(fakeDb([['111']]).db, 'U'), '111');
});

test('탈퇴는 users 행만 지운다 (나머지는 FK cascade)', async () => {
  const { db, calls } = fakeDb();
  await deleteUser(db, 'U');
  assert.deepEqual(calls, [{ sql: 'delete from "users" where "users"."id" = $1', params: ['U'] }]);
});

test('동의 판정: 두 문서 모두 동의해야 한다', async () => {
  assert.equal(await hasRequiredAgreements(fakeDb([]).db, 'U'), false);
  assert.equal(await hasRequiredAgreements(fakeDb([['terms']]).db, 'U'), false);
  assert.equal(await hasRequiredAgreements(fakeDb([['terms'], ['privacy']]).db, 'U'), true);
});

test('동의 저장: 시행 중인 두 문서에 남기고, 이미 있으면 처음 시각을 유지한다', async () => {
  const { db, calls } = fakeDb([doc('T', 'terms')], [doc('P', 'privacy')]);
  await agreeToCurrentTerms(db, 'U');
  assert.match(calls[2].sql, /^insert into "user_terms_agreements".*on conflict do nothing$/);
  assert.ok(calls[2].params.includes('T') && calls[2].params.includes('P'));
});

test('동의 저장: 문서가 하나라도 없으면 기록하지 않고 실패한다', async () => {
  const { db, calls } = fakeDb([doc('T', 'terms')], []);
  await assert.rejects(agreeToCurrentTerms(db, 'U'), /privacy/);
  assert.equal(calls.length, 2);
});

test('시행일은 한국 날짜로 비교하고 가장 최근 문서를 고른다', async () => {
  assert.equal(kstToday(new Date('2026-12-21T14:59:59Z')), '2026-12-21');
  assert.equal(kstToday(new Date('2026-12-21T15:00:00Z')), '2026-12-22');
  const { db, calls } = fakeDb();
  assert.equal(await findCurrentDocument(db, 'terms', '2026-12-22'), null);
  assert.match(calls[0].sql, /"effective_date" <= \$2\) order by .*"effective_date" desc/);
});

test('마이그레이션이 만드는 모든 테이블에 RLS를 켠다', () => {
  const sql = readFileSync(new URL('../lib/db/migrations/0000_init.sql', import.meta.url), 'utf8');
  const tables = [...sql.matchAll(/CREATE TABLE "(\w+)"/g)].map((m) => m[1]);
  assert.equal(tables.length, 5);
  for (const t of tables) assert.ok(sql.includes(`ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY`), t);
});
