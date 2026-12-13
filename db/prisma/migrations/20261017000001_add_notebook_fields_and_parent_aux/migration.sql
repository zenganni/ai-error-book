-- AlterTable
ALTER TABLE "notebooks" ADD COLUMN "cover_color" TEXT;
ALTER TABLE "notebooks" ADD COLUMN "subject" TEXT;

-- CreateTable
CREATE TABLE "binding_codes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "student_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "used_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "binding_codes_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "study_reminders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "parent_id" TEXT NOT NULL,
    "child_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "frequency" TEXT NOT NULL DEFAULT 'daily',
    "threshold" INTEGER NOT NULL DEFAULT 3,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "study_reminders_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "study_reminders_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_binding_codes_code" ON "binding_codes"("code");

-- CreateIndex
CREATE INDEX "idx_binding_codes_student_expires" ON "binding_codes"("student_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_study_reminders_parent_child" ON "study_reminders"("parent_id", "child_id");

-- CreateIndex
CREATE INDEX "idx_study_reminders_parent" ON "study_reminders"("parent_id");

-- CreateIndex
CREATE INDEX "idx_notebooks_user_subject" ON "notebooks"("user_id", "subject");
