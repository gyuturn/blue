-- 기존 테이블 기준선. 이미 테이블이 있는 운영 DB에서 실행해도 아무것도 바꾸지 않는다
CREATE TABLE IF NOT EXISTS "favorites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"house_manage_no" text NOT NULL,
	"complex_name" text NOT NULL,
	"region" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorites_user_id_house_manage_no_unique" UNIQUE("user_id","house_manage_no")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscription_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"total_score" integer NOT NULL,
	"housing_score" integer NOT NULL,
	"dependent_score" integer NOT NULL,
	"subscription_score" integer NOT NULL,
	"tier" text NOT NULL,
	"special_supply" jsonb NOT NULL,
	"input_snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"kakao_id" text PRIMARY KEY NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
