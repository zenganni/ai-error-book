-- AlterTable
ALTER TABLE "users" ADD COLUMN "parent_code" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "uq_users_parent_code" ON "users"("parent_code");
