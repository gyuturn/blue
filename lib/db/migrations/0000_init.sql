CREATE TABLE "favorites" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"house_manage_no" text NOT NULL,
	"complex_name" text NOT NULL,
	"region" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorites_user_id_house_manage_no_unique" UNIQUE("user_id","house_manage_no")
);
--> statement-breakpoint
ALTER TABLE "favorites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscription_scores" (
	"id" text PRIMARY KEY NOT NULL,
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
ALTER TABLE "subscription_scores" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "terms_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"effective_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "terms_documents_type_effective_date_unique" UNIQUE("type","effective_date"),
	CONSTRAINT "terms_documents_type_check" CHECK ("terms_documents"."type" in ('terms', 'privacy'))
);
--> statement-breakpoint
ALTER TABLE "terms_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_terms_agreements" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"terms_document_id" text NOT NULL,
	"agreed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_terms_agreements_user_id_terms_document_id_unique" UNIQUE("user_id","terms_document_id")
);
--> statement-breakpoint
ALTER TABLE "user_terms_agreements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"external_user_id" text NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_external_user_id_unique" UNIQUE("external_user_id")
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_scores" ADD CONSTRAINT "subscription_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_terms_agreements" ADD CONSTRAINT "user_terms_agreements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_terms_agreements" ADD CONSTRAINT "user_terms_agreements_terms_document_id_terms_documents_id_fk" FOREIGN KEY ("terms_document_id") REFERENCES "public"."terms_documents"("id") ON DELETE no action ON UPDATE no action;