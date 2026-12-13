/**
 * 双库 schema 等价性检查（ENG-001 §3.1 双库红线；ENG-002 §10 D-4 的长期成本）。
 *
 * Prisma 不允许 datasource.provider 用 env()，同一份模型因此有 SQLite / PostgreSQL
 * 两份 schema，由 scripts/sync-pg-schema.mjs 派生。允许的差异只有 provider 及其
 * 带来的类型渲染（DATETIME ↔ TIMESTAMP(3)、内联 PK ↔ 独立 pkey 约束、
 * 内联 FK ↔ ALTER TABLE ADD CONSTRAINT），列 / 索引 / 唯一 / 外键集合必须等价。
 *
 * 本脚本把两份 schema 各自的 DDL（prisma migrate diff --from-empty，离线、不连库）
 * 解析为规范化集合后比对；发现漂移即 exit 1，供 npm run db:parity / db:setup 链使用。
 *
 * 用法：npm run db:parity          —— 比对默认的两份 schema
 *      node scripts/check-schema-parity.mjs <sqliteSchema> <pgSchema>  —— 指定探针文件（自测用）
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 兼容 Node 18（import.meta.dirname 自 20.11 起可用）
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCHEMAS = { sqlite: "prisma/schema.prisma", pg: "prisma/pg/schema.prisma" };
const argv = process.argv.slice(2);
if (argv.length === 2) SCHEMAS.sqlite = argv[0], SCHEMAS.pg = argv[1];

function ddlOf(relSchema) {
  const cli = path.join(root, "node_modules", "prisma", "build", "index.js");
  return execFileSync(
    process.execPath,
    [cli, "migrate", "diff", "--from-empty", "--to-schema-datamodel", relSchema, "--script"],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  ).replace(/\r\n/g, "\n");
}

const TYPE_CANON = {
  DATETIME: "TIMESTAMP",
  TIMESTAMP: "TIMESTAMP",
  "TIMESTAMP(3)": "TIMESTAMP",
  "TIMESTAMP(3) WITH TIME ZONE": "TIMESTAMP",
  "TIMESTAMP WITHOUT TIME ZONE": "TIMESTAMP",
  TEXT: "TEXT",
  "CHARACTER VARYING": "TEXT",
  VARCHAR: "TEXT",
  INTEGER: "INTEGER",
  SMALLINT: "INTEGER",
  BIGINT: "INTEGER",
  SERIAL: "INTEGER",
  BOOLEAN: "BOOLEAN",
  TINYINT: "BOOLEAN",
  REAL: "REAL",
  "DOUBLE PRECISION": "REAL",
};

const canonType = (t) => TYPE_CANON[t.toUpperCase()] ?? t.toUpperCase();

function canonDefault(raw) {
  if (raw == null) return null;
  let d = raw.trim().replace(/::[a-z ]+$/i, "");
  d = d.replace(/^'(.*)'$/s, "$1");
  if (/^now\(\s*\)$/i.test(d)) d = "CURRENT_TIMESTAMP";
  if (/^(1|true|t)$/i.test(d)) d = "true";
  if (/^(0|false|f)$/i.test(d)) d = "false";
  return d;
}

// 按顶层逗号切分 CREATE TABLE 主体（忽略引号与括号内部的逗号）
function splitDecls(body) {
  const out = [];
  let buf = "", depth = 0, quote = null;
  for (const ch of body) {
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(buf.trim()); buf = ""; continue; }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

const FK_RE = /FOREIGN KEY\s*\("(\w+)"\)\s*REFERENCES\s+"?(\w+)"?\s*\("(\w+)"\)([^;]*)/i;

function fkOf(table, src) {
  const m = FK_RE.exec(src);
  if (!m) return null;
  const onDelete = /ON DELETE\s+([A-Z ]+?(?:SET NULL|CASCADE|RESTRICT|NO ACTION)?)/i.exec(m[4]);
  const onUpdate = /ON UPDATE\s+([A-Z ]+?(?:SET NULL|CASCADE|RESTRICT|NO ACTION)?)/i.exec(m[4]);
  const norm = (v) => (v || "NO ACTION").toUpperCase().trim().replace(/\s+/g, "_");
  return { key: `${table}.${m[1]}`, ref: `${m[2]}.${m[3]}`, onDelete: norm(onDelete?.[1]), onUpdate: norm(onUpdate?.[1]) };
}

function parseDdl(ddl) {
  const tables = new Map();   // table → Map<col, {type, notNull, default}>
  const pks = new Map();      // table → Set<col>
  const indexes = new Map();  // name → {table, columns, unique}
  const fks = new Map();      // `table.col` → {ref, onDelete, onUpdate}

  const createRe = /CREATE TABLE (?:IF NOT EXISTS )?"?(\w+)"?\s*\(([\s\S]*?)\n\);/g;
  let m;
  while ((m = createRe.exec(ddl))) {
    const [, table, body] = m;
    const cols = new Map();
    pks.set(table, new Set());
    for (const decl of splitDecls(body)) {
      const fk = fkOf(table, decl);
      if (fk) { fks.set(fk.key, { ref: fk.ref, onDelete: fk.onDelete, onUpdate: fk.onUpdate }); continue; }
      const pk = /^\s*(?:CONSTRAINT\s+"\w+"\s+)?PRIMARY KEY\s*\(([^)]+)\)/i.exec(decl);
      if (pk) { for (const c of pk[1].split(",")) pks.get(table).add(c.trim().replace(/"/g, "")); continue; }
      if (/^\s*(?:CONSTRAINT|UNIQUE|CHECK)\b/i.test(decl)) continue; // 唯一约束统一经 CREATE UNIQUE INDEX 比对
      const cm = /^\s*"?(\w+)"?\s+(.+)$/s.exec(decl);
      if (!cm) continue;
      const [, name, tailRaw] = cm;
      let tail = tailRaw;
      // SQLite 把 PRIMARY KEY 写在列后，PG 写成独立约束 → 先摘出，避免影响类型/默认值解析
      if (/\bPRIMARY KEY\b/i.test(tail)) { pks.get(table).add(name); tail = tail.replace(/\bPRIMARY KEY\b/i, " "); }
      const tokens = tail.trim().split(/\s+/);
      let type = tokens.shift();
      if (type === "DOUBLE" && tokens[0] === "PRECISION") type = "DOUBLE PRECISION", tokens.shift();
      if (type.toUpperCase().startsWith("TIMESTAMP") && /^(WITH|WITHOUT)$/i.test(tokens[0] ?? "")) {
        type += " " + tokens.shift();
        if (/^TIME$/i.test(tokens[0] ?? "")) type += " " + tokens.shift() + " " + tokens.shift();
      }
      const rest = tokens.join(" ");
      const def = /DEFAULT\s+((?:'[^']*'|[^,])+?)(?=\s+(?:NOT\s+NULL|NULL)|$)/i.exec(rest);
      cols.set(name, {
        type: canonType(type),
        notNull: /\bNOT NULL\b/i.test(rest),
        default: def ? canonDefault(def[1]) : null,
      });
    }
    tables.set(table, cols);
  }

  const idxRe = /CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF NOT EXISTS\s+)?"?(\w+)"?\s+ON\s+"?(\w+)"?\s*\(([^)]+)\)/g;
  while ((m = idxRe.exec(ddl))) {
    indexes.set(m[2], {
      table: m[3],
      columns: m[4].split(",").map((c) => c.trim().replace(/"/g, "")),
      unique: Boolean(m[1]),
    });
  }

  // PG 的外键写在表外：ALTER TABLE "t" ADD CONSTRAINT "..." FOREIGN KEY (...) REFERENCES ...
  const alterRe = /ALTER TABLE (?:IF NOT EXISTS )?"?(\w+)"? ADD\s+[\s\S]*?FOREIGN KEY[\s\S]*?(?=\n--|\nALTER|\n$|$)/g;
  while ((m = alterRe.exec(ddl))) {
    const fk = fkOf(m[1], m[0]);
    if (fk) fks.set(fk.key, { ref: fk.ref, onDelete: fk.onDelete, onUpdate: fk.onUpdate });
  }

  return { tables, pks, indexes, fks };
}

function main() {
  let sqlite, pg;
  try {
    sqlite = parseDdl(ddlOf(SCHEMAS.sqlite));
    pg = parseDdl(ddlOf(SCHEMAS.pg));
  } catch (err) {
    console.error("导出/解析 DDL 失败：", err.message);
    process.exit(2);
  }

  const diffs = [];
  const push = (kind, key, a, b) => diffs.push({ kind, key, sqlite: a, pg: b });

  const tA = [...sqlite.tables.keys()].sort();
  const tB = [...pg.tables.keys()].sort();
  if (tA.join() !== tB.join()) {
    push("表集合", "仅存在于一侧", tA.filter((x) => !pg.tables.has(x)).join(",") || "-", tB.filter((x) => !sqlite.tables.has(x)).join(",") || "-");
  }

  for (const table of tA.filter((x) => pg.tables.has(x))) {
    const cA = sqlite.tables.get(table), cB = pg.tables.get(table);
    for (const c of cA.keys()) {
      if (!cB.has(c)) { push("列", `${table}.${c}`, "存在", "缺失"); continue; }
      const a = cA.get(c), b = cB.get(c);
      if (a.type !== b.type) push("列类型", `${table}.${c}`, a.type, b.type);
      if (a.notNull !== b.notNull) push("列可空", `${table}.${c}`, String(a.notNull), String(b.notNull));
      if (a.default !== b.default) push("列默认值", `${table}.${c}`, a.default, b.default);
    }
    for (const c of cB.keys()) if (!cA.has(c)) push("列", `${table}.${c}`, "缺失", "存在");
    const pA = [...sqlite.pks.get(table)].sort().join(), pB = [...pg.pks.get(table)].sort().join();
    if (pA !== pB) push("主键列", table, pA, pB);
  }

  const cmpIdx = (unique) => {
    const label = unique ? "唯一约束" : "索引";
    const pick = (p) => new Map([...p.indexes].filter(([, v]) => v.unique === unique));
    const [a, b] = [pick(sqlite), pick(pg)];
    for (const [name, v] of a) {
      const w = b.get(name);
      if (!w) push(label, name, `${v.table}(${v.columns.join(",")})`, "缺失");
      else if (v.table !== w.table || v.columns.join() !== w.columns.join()) {
        push(`${label}定义`, name, `${v.table}(${v.columns.join(",")})`, `${w.table}(${w.columns.join(",")})`);
      }
    }
    for (const [name, v] of b) if (!a.has(name)) push(label, name, "缺失", `${v.table}(${v.columns.join(",")})`);
  };
  cmpIdx(false);
  cmpIdx(true);

  const fkDesc = (v) => `${v.ref} ${v.onDelete}/${v.onUpdate}`;
  for (const [k, v] of sqlite.fks) {
    const w = pg.fks.get(k);
    if (!w) push("外键", k, fkDesc(v), "缺失");
    else if (fkDesc(v) !== fkDesc(w)) push("外键动作", k, fkDesc(v), fkDesc(w));
  }
  for (const [k, v] of pg.fks) if (!sqlite.fks.has(k)) push("外键", k, "缺失", fkDesc(v));

  const nCols = (p) => [...p.tables.values()].reduce((s, t) => s + t.size, 0);
  const nIdx = (p, u) => [...p.indexes.values()].filter((v) => v.unique === u).length;
  console.log("双库 schema 等价性比对（SQLite vs PostgreSQL，离线解析 DDL）：");
  const rows = {
    表: `${sqlite.tables.size} / ${pg.tables.size}`,
    列: `${nCols(sqlite)} / ${nCols(pg)}`,
    索引: `${nIdx(sqlite, false)} / ${nIdx(pg, false)}`,
    唯一约束: `${nIdx(sqlite, true)} / ${nIdx(pg, true)}`,
    外键: `${sqlite.fks.size} / ${pg.fks.size}`,
  };
  for (const [k, v] of Object.entries(rows)) console.log(`  ${k.padEnd(5, "　")}${v}`);

  if (!diffs.length) {
    console.log("\n✅ 列/主键/索引/唯一/外键集合完全等价，差异仅在 provider 类型渲染层面。");
    return;
  }
  console.log(`\n❌ 发现 ${diffs.length} 处漂移：`);
  for (const d of diffs) console.log(`  · [${d.kind}] ${d.key}\n      SQLite: ${d.sqlite}\n      PG    : ${d.pg}`);
  console.log("\n修复方式：只改 prisma/schema.prisma，再 npm run db:sync:pg 重新派生 PG 变体（勿手改派生产物）。");
  process.exit(1);
}

main();
