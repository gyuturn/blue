import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDatabaseUrl } from '../lib/db/connection.ts';

test('vercel pull이 쓴 [SENSITIVE]는 미설정으로 본다', () => {
  assert.equal(resolveDatabaseUrl('[SENSITIVE]'), undefined);
});

test('실제 주소와 미설정은 그대로 둔다', () => {
  const url = 'postgres://user:pw@db.example.com:6543/postgres';
  assert.equal(resolveDatabaseUrl(url), url);
  assert.equal(resolveDatabaseUrl(undefined), undefined);
});
