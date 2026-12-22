-- #234 2단계: 새 코드 배포가 끝난 뒤에 적용한다. 이전 코드는 users 행을 만들지 않아, 먼저 걸면 저장이 실패한다
-- 기존 점수·찜의 주인을 users에 채운다. 이미 있는 행(role 포함)은 건드리지 않는다
INSERT INTO "users" ("kakao_id", "created_at")
SELECT "user_id", min("created_at") FROM (
	SELECT "user_id", "created_at" FROM "subscription_scores"
	UNION ALL
	SELECT "user_id", "created_at" FROM "favorites"
) AS "owners"
GROUP BY "user_id"
ON CONFLICT ("kakao_id") DO NOTHING;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'favorites_user_id_users_kakao_id_fk' AND conrelid = 'public.favorites'::regclass) THEN
		ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_users_kakao_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("kakao_id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'subscription_scores_user_id_users_kakao_id_fk' AND conrelid = 'public.subscription_scores'::regclass) THEN
		ALTER TABLE "subscription_scores" ADD CONSTRAINT "subscription_scores_user_id_users_kakao_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("kakao_id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;
