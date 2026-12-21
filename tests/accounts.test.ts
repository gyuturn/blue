import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { deleteAccount, ensureUser, findConsent, recordConsent, upsertLogin } from '../lib/db/accounts.ts';

// 실제 DB 없이 나가는 SQL을 기록한다. transaction은 같은 연결로 콜백만 실행한다
function fakeDb(rows: unknown[][] = []) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db = drizzle(async (sql, params) => {
    calls.push({ sql, params });
    return { rows };
  });
  let transactions = 0;
  Object.assign(db, {
    transaction: async (fn: (tx: typeof db) => Promise<unknown>) => {
      transactions++;
      return fn(db);
    },
  });
  return { db: db as never, calls, transactions: () => transactions };
}

test('로그인 upsert는 충돌 시 last_login_at만 바꾸고 role은 건드리지 않는다', async () => {
  const { db, calls } = fakeDb();
  await upsertLogin(db, '111', new Date('2026-12-22T00:00:00Z'));
  const [, update] = calls[0].sql.split('on conflict');
  assert.match(update, /\("kakao_id"\) do update set "last_login_at" = \$\d+$/);
  assert.ok(!calls[0].params.includes('admin') && !calls[0].params.includes('user'));
});

test('ensureUser는 이미 있는 행을 바꾸지 않는다', async () => {
  const { db, calls } = fakeDb();
  await ensureUser(db, '111');
  assert.match(calls[0].sql, /on conflict do nothing$/);
});

test('동의 저장: users를 먼저 보장하고, 같은 버전이면 처음 시각을 유지한다', async () => {
  const { db, calls, transactions } = fakeDb();
  await recordConsent(db, '111', { version: 'v1', agreedAt: new Date() });
  assert.equal(transactions(), 1);
  assert.match(calls[0].sql, /^insert into "users"/);
  assert.match(calls[1].sql, /^insert into "user_terms_agreements".*on conflict do nothing$/);
});

test('동의 기록이 없으면 null', async () => {
  assert.equal(await findConsent(fakeDb().db, '111'), null);
});

test('탈퇴: 한 트랜잭션에서 해당 사용자의 네 테이블을 지우고 users는 마지막이다', async () => {
  const { db, calls, transactions } = fakeDb();
  await deleteAccount(db, '111');
  assert.equal(transactions(), 1);
  assert.deepEqual(
    calls.map((c) => c.sql.match(/^delete from "(\w+)" where/)?.[1]),
    ['subscription_scores', 'favorites', 'user_terms_agreements', 'users'],
  );
  for (const c of calls) assert.deepEqual(c.params, ['111']);
});

test('마이그레이션이 만드는 모든 테이블에 RLS를 켠다', () => {
  const dir = new URL('../lib/db/migrations/', import.meta.url);
  const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const tables = [...sql.matchAll(/CREATE TABLE IF NOT EXISTS "(\w+)"/g)].map((m) => m[1]);
  assert.equal(tables.length, 4);
  for (const t of tables) assert.ok(sql.includes(`ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY`), t);
});
