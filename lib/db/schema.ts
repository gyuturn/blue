import { pgTable, text, integer, jsonb, timestamp, date, unique, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { ulid } from 'ulid';

// 모든 테이블의 기본 키는 앱이 만드는 ULID다 (#236). 앱 안에서는 사용자를 항상 users.id로 가리킨다
const id = () => text('id').primaryKey().$defaultFn(() => ulid());
const userId = () => text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' });
const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();

// 카카오 로그인 때마다 upsert한다. role은 운영자가 SQL로만 바꾸고 앱은 절대 쓰지 않는다 (#232)
export const users = pgTable('users', {
  id: id(),
  // 카카오 회원번호. 카카오와 통신할 때만 쓴다
  externalUserId: text('external_user_id').notNull().unique(),
  role: text('role').notNull().default('user'),
  createdAt: createdAt(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }).defaultNow().notNull(),
}).enableRLS();

export type User = typeof users.$inferSelect;

// 약관·처리방침 본문(마크다운). 내용이 바뀌면 행을 고치지 말고 새 시행일의 행을 추가한다 — 동의 이력이 가리키는 본문이 바뀌면 안 된다
export const termsDocuments = pgTable('terms_documents', {
  id: id(),
  type: text('type', { enum: ['terms', 'privacy'] }).notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  effectiveDate: date('effective_date').notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique().on(t.type, t.effectiveDate),
  check('terms_documents_type_check', sql`${t.type} in ('terms', 'privacy')`),
]).enableRLS();

export type TermsDocument = typeof termsDocuments.$inferSelect;

// 동의 이력. 문서마다 한 행, 처음 동의한 시각을 남긴다
export const userTermsAgreements = pgTable('user_terms_agreements', {
  id: id(),
  userId: userId(),
  termsDocumentId: text('terms_document_id').notNull().references(() => termsDocuments.id),
  agreedAt: timestamp('agreed_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [unique().on(t.userId, t.termsDocumentId)]).enableRLS();

export type UserTermsAgreement = typeof userTermsAgreements.$inferSelect;

export const subscriptionScores = pgTable('subscription_scores', {
  id: id(),
  userId: userId(),
  totalScore: integer('total_score').notNull(),
  housingScore: integer('housing_score').notNull(),
  dependentScore: integer('dependent_score').notNull(),
  subscriptionScore: integer('subscription_score').notNull(),
  tier: text('tier').notNull(),
  specialSupply: jsonb('special_supply').notNull(),
  inputSnapshot: jsonb('input_snapshot').notNull(),
  createdAt: createdAt(),
}).enableRLS();

export type SubscriptionScore = typeof subscriptionScores.$inferSelect;
export type NewSubscriptionScore = typeof subscriptionScores.$inferInsert;

export const favorites = pgTable('favorites', {
  id: id(),
  userId: userId(),
  houseManageNo: text('house_manage_no').notNull(),
  complexName: text('complex_name').notNull(),
  region: text('region'),
  createdAt: createdAt(),
}, (t) => [unique().on(t.userId, t.houseManageNo)]).enableRLS();

export type Favorite = typeof favorites.$inferSelect;
export type NewFavorite = typeof favorites.$inferInsert;
