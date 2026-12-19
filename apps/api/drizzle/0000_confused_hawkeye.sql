CREATE TABLE "exercises" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	"server_received_at" bigint NOT NULL,
	"last_device_id" text NOT NULL,
	"name" text NOT NULL,
	"primary_muscle" text NOT NULL,
	"equipment" text NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "program_exercises" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	"server_received_at" bigint NOT NULL,
	"last_device_id" text NOT NULL,
	"program_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"target_sets" integer NOT NULL,
	"target_reps_min" integer NOT NULL,
	"target_reps_max" integer NOT NULL,
	"target_rpe" double precision,
	"rest_seconds" integer
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	"server_received_at" bigint NOT NULL,
	"last_device_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "workout_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	"server_received_at" bigint NOT NULL,
	"last_device_id" text NOT NULL,
	"program_id" uuid,
	"name" text NOT NULL,
	"started_at" bigint NOT NULL,
	"ended_at" bigint,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "workout_sets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	"server_received_at" bigint NOT NULL,
	"last_device_id" text NOT NULL,
	"session_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"set_index" integer NOT NULL,
	"weight_kg" double precision NOT NULL,
	"reps" integer NOT NULL,
	"rpe" double precision,
	"is_warmup" boolean DEFAULT false NOT NULL,
	"completed_at" bigint
);
--> statement-breakpoint
ALTER TABLE "program_exercises" ADD CONSTRAINT "program_exercises_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_exercises" ADD CONSTRAINT "program_exercises_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sessions" ADD CONSTRAINT "workout_sessions_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD CONSTRAINT "workout_sets_session_id_workout_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."workout_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD CONSTRAINT "workout_sets_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_pg_exercises_received_at" ON "exercises" USING btree ("server_received_at");--> statement-breakpoint
CREATE INDEX "idx_pg_program_exercises_received_at" ON "program_exercises" USING btree ("server_received_at");--> statement-breakpoint
CREATE INDEX "idx_pg_program_exercises_program" ON "program_exercises" USING btree ("program_id","position");--> statement-breakpoint
CREATE INDEX "idx_pg_programs_received_at" ON "programs" USING btree ("server_received_at");--> statement-breakpoint
CREATE INDEX "idx_pg_workout_sessions_received_at" ON "workout_sessions" USING btree ("server_received_at");--> statement-breakpoint
CREATE INDEX "idx_pg_workout_sessions_started_at" ON "workout_sessions" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "idx_pg_workout_sets_received_at" ON "workout_sets" USING btree ("server_received_at");--> statement-breakpoint
CREATE INDEX "idx_pg_workout_sets_session" ON "workout_sets" USING btree ("session_id","set_index");