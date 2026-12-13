/**
 * 由 prisma/schema.prisma 派生 PostgreSQL 变体 prisma/pg/schema.prisma。
 * Prisma 不允许 datasource.provider 使用 env()，双 provider 需两份 schema；
 * 本脚本保证两份「除 provider 外逐字一致」，避免手工同步漂移。
 *
 * 用法：npm run db:sync:pg
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 兼容 Node 18（import.meta.dirname 自 20.11 起可用）
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcPath = path.join(root, "prisma", "schema.prisma");
const dstDir = path.join(root, "prisma", "pg");
const dstPath = path.join(dstDir, "schema.prisma");

const src = fs.readFileSync(srcPath, "utf8");
// 兼容 CRLF/LF：按行定位 provider，而非整块硬编码匹配
if (!/datasource\s+db\s*\{[^}]*provider\s*=\s*"sqlite"/s.test(src)) {
  console.error("未找到 SQLite datasource 块，schema.prisma 可能已被改动，请检查。");
  process.exit(1);
}

const header =
  "// 【自动生成·请勿手改】本文件由 prisma/schema.prisma 派生，仅 datasource.provider 不同。\n" +
  "// 修改字段/索引请改 prisma/schema.prisma，再执行 npm run db:sync:pg 重新派生。\n";

const out = src.replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"').replace("本文件为 SQLite 变体", "本文件为 PostgreSQL 变体");

fs.mkdirSync(dstDir, { recursive: true });
fs.writeFileSync(dstPath, header + out, "utf8");
console.log("已派生：prisma/pg/schema.prisma（provider=postgresql）");
