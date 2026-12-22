-- #234 1단계: 새 코드 배포(머지) 전에 적용한다. 이전 코드와도 호환되고, 다시 실행해도 안전하다
-- RLS는 정책 없이 켠다: Supabase Data API(anon/authenticated)는 막히고, 테이블 소유자인 앱 연결은 그대로 동작한다
CREATE TABLE IF NOT EXISTS "user_terms_agreements" (
	"kakao_id" text NOT NULL,
	"terms_version" text NOT NULL,
	"agreed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "user_terms_agreements_kakao_id_terms_version_pk" PRIMARY KEY("kakao_id","terms_version")
);
--> statement-breakpoint
ALTER TABLE "user_terms_agreements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "favorites" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "subscription_scores" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_login_at" timestamp with time zone;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_terms_agreements_kakao_id_users_kakao_id_fk' AND conrelid = 'public.user_terms_agreements'::regclass) THEN
		ALTER TABLE "user_terms_agreements" ADD CONSTRAINT "user_terms_agreements_kakao_id_users_kakao_id_fk" FOREIGN KEY ("kakao_id") REFERENCES "public"."users"("kakao_id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
