-- CreateTable
CREATE TABLE "classes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacher_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "subject" TEXT,
    "grade" TEXT,
    "stage" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "classes_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "class_members" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "class_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "joined_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "class_members_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "class_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "assignments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "created_by" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT,
    "description" TEXT,
    "requirement" TEXT,
    "deadline" DATETIME NOT NULL,
    "deadline_time" TEXT NOT NULL DEFAULT '23:59',
    "allow_resubmit" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "assignments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "assignment_classes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assignment_id" TEXT NOT NULL,
    "class_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assignment_classes_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "assignment_classes_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "classes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "assignment_questions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assignment_id" TEXT NOT NULL,
    "source_entry_id" TEXT,
    "order_no" INTEGER NOT NULL DEFAULT 1,
    "text" TEXT,
    "image_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assignment_questions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "assignment_questions_source_entry_id_fkey" FOREIGN KEY ("source_entry_id") REFERENCES "wrong_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "assignment_questions_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "entry_images" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "assignment_submissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assignment_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "text" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "score" INTEGER,
    "teacher_comment" TEXT,
    "is_late" BOOLEAN NOT NULL DEFAULT false,
    "resubmit_count" INTEGER NOT NULL DEFAULT 0,
    "submitted_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "graded_at" DATETIME,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "assignment_submissions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "assignment_submissions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "submission_images" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "submission_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'SUBMISSION',
    "order_no" INTEGER NOT NULL DEFAULT 1,
    "storage_key" TEXT NOT NULL,
    "file_name" TEXT,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "compressed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "submission_images_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "assignment_submissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "parent_bindings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "parent_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "parent_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requested_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at" DATETIME,
    "revoked_at" DATETIME,
    CONSTRAINT "parent_bindings_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "parent_bindings_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_classes_code" ON "classes"("code");

-- CreateIndex
CREATE INDEX "idx_classes_teacher_created" ON "classes"("teacher_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_classes_status" ON "classes"("status", "teacher_id");

-- CreateIndex
CREATE INDEX "idx_class_members_user" ON "class_members"("user_id", "class_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_class_members_class_user" ON "class_members"("class_id", "user_id");

-- CreateIndex
CREATE INDEX "idx_assignments_created_deadline" ON "assignments"("created_by", "deadline");

-- CreateIndex
CREATE INDEX "idx_assignments_status_deadline" ON "assignments"("status", "deadline");

-- CreateIndex
CREATE INDEX "idx_assignment_classes_class" ON "assignment_classes"("class_id", "assignment_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignment_classes_pair" ON "assignment_classes"("assignment_id", "class_id");

-- CreateIndex
CREATE INDEX "idx_assignment_questions_asg_order" ON "assignment_questions"("assignment_id", "order_no");

-- CreateIndex
CREATE INDEX "idx_assignment_questions_entry" ON "assignment_questions"("source_entry_id");

-- CreateIndex
CREATE INDEX "idx_assignment_submissions_student" ON "assignment_submissions"("student_id", "submitted_at");

-- CreateIndex
CREATE INDEX "idx_assignment_submissions_status" ON "assignment_submissions"("assignment_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignment_submissions_pair" ON "assignment_submissions"("assignment_id", "student_id");

-- CreateIndex
CREATE INDEX "idx_submission_images_sub_order" ON "submission_images"("submission_id", "order_no");

-- CreateIndex
CREATE INDEX "idx_submission_images_key" ON "submission_images"("storage_key");

-- CreateIndex
CREATE INDEX "idx_parent_bindings_parent_status" ON "parent_bindings"("parent_id", "status");

-- CreateIndex
CREATE INDEX "idx_parent_bindings_student_status" ON "parent_bindings"("student_id", "status");

-- CreateIndex
CREATE INDEX "idx_parent_bindings_pair" ON "parent_bindings"("parent_id", "student_id");
