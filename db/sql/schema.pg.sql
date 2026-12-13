-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "stage" TEXT,
    "enroll_year" INTEGER,
    "language" TEXT NOT NULL DEFAULT 'ZH',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notebooks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "entry_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notebooks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wrong_entries" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "notebook_id" TEXT NOT NULL,
    "subject" TEXT,
    "grade_term" TEXT,
    "paper_level" TEXT,
    "error_status" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "mastery" TEXT NOT NULL DEFAULT 'NEW',
    "review_stage" INTEGER NOT NULL DEFAULT 0,
    "next_review_at" TIMESTAMP(3),
    "mastered_at" TIMESTAMP(3),
    "stem" TEXT NOT NULL,
    "answer" TEXT,
    "analysis" TEXT,
    "note" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "source_meta" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wrong_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_images" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "entry_id" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'ORIGINAL',
    "image_path" TEXT NOT NULL,
    "original_slice_path" TEXT,
    "masked_slice_path" TEXT,
    "question_frame" TEXT,
    "handwriting_frame" TEXT,
    "sha256" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entry_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "parent_id" TEXT,
    "name" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'CUSTOM',
    "subject" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "entry_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_tags" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "entry_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entry_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_records" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "entry_id" TEXT,
    "subject" TEXT,
    "difficulty" TEXT NOT NULL,
    "stem" TEXT NOT NULL,
    "reference_answer" TEXT NOT NULL,
    "user_answer" TEXT,
    "result" TEXT,
    "is_correct" BOOLEAN,
    "judge_note" TEXT,
    "answered_at" TIMESTAMP(3),
    "judged_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "practice_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "entry_id" TEXT NOT NULL,
    "review_stage" INTEGER NOT NULL,
    "previous_stage" INTEGER,
    "result" TEXT NOT NULL,
    "next_review_at" TIMESTAMP(3),
    "note" TEXT,
    "reviewed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "page_count" INTEGER NOT NULL DEFAULT 0,
    "question_count" INTEGER NOT NULL DEFAULT 0,
    "confirmed_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "sheet_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_pages" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "image_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "image_path" TEXT NOT NULL,
    "sha256" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sheet_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_questions" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "is_selected" BOOLEAN NOT NULL DEFAULT true,
    "question_frame" TEXT,
    "handwriting_frame" TEXT,
    "original_slice_path" TEXT,
    "masked_slice_path" TEXT,
    "stem" TEXT,
    "answer" TEXT,
    "analysis" TEXT,
    "subject" TEXT,
    "mastery" TEXT,
    "entry_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sheet_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_configs" (
    "id" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "encrypted_api_key" TEXT,
    "model" TEXT NOT NULL,
    "timeout" INTEGER NOT NULL DEFAULT 180,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prompt_templates" (
    "id" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prompt_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_call_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "feature" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "latency_ms" INTEGER,
    "prompt_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "is_cached" BOOLEAN NOT NULL DEFAULT false,
    "error_code" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_call_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_configs" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_configs_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "data_tasks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "artifact_path" TEXT,
    "artifact_name" TEXT,
    "size_bytes" INTEGER,
    "precheck_meta" TEXT,
    "error_code" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "data_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" TEXT,
    "level" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "ip" TEXT,
    "user_agent" TEXT,
    "detail_meta" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_credentials" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "name" TEXT NOT NULL,
    "access_key_id" TEXT NOT NULL,
    "encrypted_secret" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "api_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_users_email" ON "users"("email");

-- CreateIndex
CREATE INDEX "idx_users_role_active" ON "users"("role", "is_active");

-- CreateIndex
CREATE INDEX "idx_notebooks_user_created" ON "notebooks"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_notebooks_user_name" ON "notebooks"("user_id", "name");

-- CreateIndex
CREATE INDEX "idx_wrong_entries_user_created" ON "wrong_entries"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_wrong_entries_user_next_review" ON "wrong_entries"("user_id", "next_review_at");

-- CreateIndex
CREATE INDEX "idx_wrong_entries_notebook" ON "wrong_entries"("notebook_id");

-- CreateIndex
CREATE INDEX "idx_wrong_entries_user_mastery" ON "wrong_entries"("user_id", "mastery");

-- CreateIndex
CREATE INDEX "idx_wrong_entries_user_subject" ON "wrong_entries"("user_id", "subject");

-- CreateIndex
CREATE INDEX "idx_entry_images_user_created" ON "entry_images"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_entry_images_entry" ON "entry_images"("entry_id");

-- CreateIndex
CREATE INDEX "idx_entry_images_sha256" ON "entry_images"("sha256");

-- CreateIndex
CREATE INDEX "idx_tags_user_parent" ON "tags"("user_id", "parent_id");

-- CreateIndex
CREATE INDEX "idx_tags_scope_subject" ON "tags"("scope", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "uq_tags_user_parent_name" ON "tags"("user_id", "parent_id", "name");

-- CreateIndex
CREATE INDEX "idx_entry_tags_user_tag" ON "entry_tags"("user_id", "tag_id");

-- CreateIndex
CREATE INDEX "idx_entry_tags_tag" ON "entry_tags"("tag_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_entry_tags_entry_tag" ON "entry_tags"("entry_id", "tag_id");

-- CreateIndex
CREATE INDEX "idx_practice_user_created" ON "practice_records"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_practice_user_difficulty" ON "practice_records"("user_id", "difficulty");

-- CreateIndex
CREATE INDEX "idx_practice_entry" ON "practice_records"("entry_id");

-- CreateIndex
CREATE INDEX "idx_review_logs_user_reviewed" ON "review_logs"("user_id", "reviewed_at");

-- CreateIndex
CREATE INDEX "idx_review_logs_entry" ON "review_logs"("entry_id");

-- CreateIndex
CREATE INDEX "idx_review_logs_user_next" ON "review_logs"("user_id", "next_review_at");

-- CreateIndex
CREATE INDEX "idx_sheet_sessions_user_created" ON "sheet_sessions"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_sheet_sessions_user_status" ON "sheet_sessions"("user_id", "status");

-- CreateIndex
CREATE INDEX "idx_sheet_pages_user" ON "sheet_pages"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_sheet_pages_session_order" ON "sheet_pages"("session_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_sheet_questions_user_status" ON "sheet_questions"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_sheet_questions_session_order" ON "sheet_questions"("session_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "uq_ai_configs_feature" ON "ai_configs"("feature");

-- CreateIndex
CREATE INDEX "idx_prompt_templates_feature_active" ON "prompt_templates"("feature", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "uq_prompt_templates_feature_name" ON "prompt_templates"("feature", "name");

-- CreateIndex
CREATE INDEX "idx_ai_call_logs_user_created" ON "ai_call_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_ai_call_logs_feature_created" ON "ai_call_logs"("feature", "created_at");

-- CreateIndex
CREATE INDEX "idx_data_tasks_user_created" ON "data_tasks"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_data_tasks_user_type_status" ON "data_tasks"("user_id", "type", "status");

-- CreateIndex
CREATE INDEX "idx_audit_logs_created" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "idx_audit_logs_user_created" ON "audit_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_audit_logs_level_created" ON "audit_logs"("level", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_api_credentials_access_key" ON "api_credentials"("access_key_id");

-- CreateIndex
CREATE INDEX "idx_api_credentials_status" ON "api_credentials"("status");

-- AddForeignKey
ALTER TABLE "notebooks" ADD CONSTRAINT "notebooks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wrong_entries" ADD CONSTRAINT "wrong_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wrong_entries" ADD CONSTRAINT "wrong_entries_notebook_id_fkey" FOREIGN KEY ("notebook_id") REFERENCES "notebooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_images" ADD CONSTRAINT "entry_images_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_images" ADD CONSTRAINT "entry_images_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "wrong_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags" ADD CONSTRAINT "tags_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags" ADD CONSTRAINT "tags_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "wrong_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_records" ADD CONSTRAINT "practice_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_records" ADD CONSTRAINT "practice_records_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "wrong_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "wrong_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_sessions" ADD CONSTRAINT "sheet_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_pages" ADD CONSTRAINT "sheet_pages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sheet_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_pages" ADD CONSTRAINT "sheet_pages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_pages" ADD CONSTRAINT "sheet_pages_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "entry_images"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_questions" ADD CONSTRAINT "sheet_questions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sheet_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_questions" ADD CONSTRAINT "sheet_questions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_questions" ADD CONSTRAINT "sheet_questions_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "wrong_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_call_logs" ADD CONSTRAINT "ai_call_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_tasks" ADD CONSTRAINT "data_tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_credentials" ADD CONSTRAINT "api_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

