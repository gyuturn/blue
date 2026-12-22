// users·약관 동의 이력 쿼리 (#234). 테스트에서 다른 연결을 넣을 수 있게 db를 인자로 받는다.
import { desc, eq } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { Consent } from '../auth/termsConsent.ts';
import { favorites, subscriptionScores, users, userTermsAgreements } from './schema.ts';

type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

/** 로그인 기록. 이미 있는 행은 last_login_at만 바꾼다 — role을 덮어쓰면 관리자 권한이 사라진다 */
export async function upsertLogin(db: Db, kakaoId: string, now = new Date()): Promise<void> {
  await db
    .insert(users)
    .values({ kakaoId, lastLoginAt: now })
    .onConflictDoUpdate({ target: users.kakaoId, set: { lastLoginAt: now } });
}

/** 점수·찜·동의의 FK 대상이 되는 행을 보장한다 (DB 장애 중에 로그인한 세션은 행이 없을 수 있다) */
export async function ensureUser(db: Db, kakaoId: string): Promise<void> {
  await db.insert(users).values({ kakaoId }).onConflictDoNothing();
}

/** 가장 최근 동의. 없으면 null */
export async function findConsent(db: Db, kakaoId: string): Promise<Consent | null> {
  const [row] = await db
    .select({ version: userTermsAgreements.termsVersion, agreedAt: userTermsAgreements.agreedAt })
    .from(userTermsAgreements)
    .where(eq(userTermsAgreements.kakaoId, kakaoId))
    .orderBy(desc(userTermsAgreements.agreedAt))
    .limit(1);
  return row ?? null;
}

/** 동의 기록. 같은 버전에 다시 동의하면 처음 시각을 유지한다 */
export async function recordConsent(db: Db, kakaoId: string, consent: Consent): Promise<void> {
  await db.transaction(async (tx) => {
    await ensureUser(tx, kakaoId);
    await tx
      .insert(userTermsAgreements)
      .values({ kakaoId, termsVersion: consent.version, agreedAt: consent.agreedAt })
      .onConflictDoNothing();
  });
}

/** 탈퇴: 모두 지워지거나 모두 남는다. FK cascade를 걸기 전에도 동작하도록 테이블마다 직접 지운다 */
export async function deleteAccount(db: Db, kakaoId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(subscriptionScores).where(eq(subscriptionScores.userId, kakaoId));
    await tx.delete(favorites).where(eq(favorites.userId, kakaoId));
    await tx.delete(userTermsAgreements).where(eq(userTermsAgreements.kakaoId, kakaoId));
    await tx.delete(users).where(eq(users.kakaoId, kakaoId));
  });
}
