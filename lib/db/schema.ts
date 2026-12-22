import { pgTable, uuid, text, integer, jsonb, timestamp, unique, primaryKey } from 'drizzle-orm/pg-core';

// 카카오 로그인 때마다 upsert한다. role은 운영자가 SQL로만 바꾸고 앱은 절대 쓰지 않는다 (#232)
export const users = pgTable('users', {
  kakaoId: text('kakao_id').primaryKey(),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  // 이 컬럼이 생긴 뒤 로그인한 적이 없으면 null
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
}).enableRLS();

export type User = typeof users.$inferSelect;

// 약관·처리방침 동의 이력. 버전마다 한 행, 처음 동의한 시각을 남긴다
export const userTermsAgreements = pgTable('user_terms_agreements', {
  kakaoId: text('kakao_id').notNull().references(() => users.kakaoId, { onDelete: 'cascade' }),
  termsVersion: text('terms_version').notNull(),
  agreedAt: timestamp('agreed_at', { withTimezone: true }).notNull(),
}, (t) => [primaryKey({ columns: [t.kakaoId, t.termsVersion] })]).enableRLS();

export type UserTermsAgreement = typeof userTermsAgreements.$inferSelect;

export const subscriptionScores = pgTable('subscription_scores', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: text('user_id').notNull().references(() => users.kakaoId, { onDelete: 'cascade' }),
  totalScore: integer('total_score').notNull(),
  housingScore: integer('housing_score').notNull(),
  dependentScore: integer('dependent_score').notNull(),
  subscriptionScore: integer('subscription_score').notNull(),
  tier: text('tier').notNull(),
  specialSupply: jsonb('special_supply').notNull(),
  inputSnapshot: jsonb('input_snapshot').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}).enableRLS();

export type SubscriptionScore = typeof subscriptionScores.$inferSelect;
export type NewSubscriptionScore = typeof subscriptionScores.$inferInsert;

export const favorites = pgTable('favorites', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: text('user_id').notNull().references(() => users.kakaoId, { onDelete: 'cascade' }),
  houseManageNo: text('house_manage_no').notNull(),
  complexName: text('complex_name').notNull(),
  region: text('region'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [unique().on(t.userId, t.houseManageNo)]).enableRLS();

export type Favorite = typeof favorites.$inferSelect;
export type NewFavorite = typeof favorites.$inferInsert;
