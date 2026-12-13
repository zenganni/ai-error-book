-- AlterTable：补 ai_configs.cost_limit（月度费用上限，元；null 表示不限）。
-- 初始迁移 20261010023925 建表时漏建该列，与 schema.prisma 声明不同步，本迁移对齐。
ALTER TABLE "ai_configs" ADD COLUMN "cost_limit" INTEGER;
