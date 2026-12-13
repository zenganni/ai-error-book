-- AlterTable：补 ai_configs.cost_limit（月度费用上限，元；null 表示不限）。
-- 初始迁移 20261010023653 建表时漏建该列，而 schema.prisma 已声明 costLimit，
-- 导致种子 upsert 返回全字段时报 "column cost_limit does not exist"。
ALTER TABLE "ai_configs" ADD COLUMN "cost_limit" INTEGER;
