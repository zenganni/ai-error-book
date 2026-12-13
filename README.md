# AI 错题本 · 从错因分析到间隔复习

学生提交一道错题后，系统保存题目、错因和标签，按复习结果调整下次出现的日期。教师可以布置、批改作业，家长通过绑定关系查看学习情况。

**React 18 · Vite · Express · Prisma · SQLite / PostgreSQL**

## 关键实现

| 问题 | 实现 | 源码 |
| --- | --- | --- |
| 谁能分析这张图片？ | 根据当前用户和图片 ID 查询，确认归属后再调用分析服务 | [分析接口](server/src/routes/analyze.js) · [权限控制](server/src/middleware/guards.js) |
| 重复分析或模型不可用怎么办？ | 复用符合条件的缓存，可强制刷新。未配置上游或调用失败时返回错误，模拟结果仅供测试 | [AI 服务](server/src/services/ai.js) · [供应商适配](server/src/services/providers.js) |
| 答错的题何时再出现？ | 答错回到第一阶段，次日再练。答对依次推进，达到掌握条件后停止排期，并保留复习记录 | [复习算法](server/src/services/review.js) · [复习接口](server/src/routes/reviews.js) |
| 两套数据库如何保持一致？ | 比较迁移目标的列、主键、索引、唯一约束和外键 | [Prisma 数据模型](db/prisma/schema.prisma) · [一致性检查](db/scripts/check-schema-parity.mjs) |

## 本地运行

使用 Node.js 24，以下命令在项目根目录执行。先复制两个配置模板，以独立的本地测试库运行。

```sh
npm ci
npm --prefix db ci
npm --prefix server ci
cp db/.env.example db/.env
cp server/.env.example server/.env
node -e "require('fs').closeSync(require('fs').openSync('db/prisma/dev.db','a'))"
```

- 在 db/.env 设置 SEED_ADMIN_PASSWORD。需要学生和教师示例时设置 SEED_DEMO=true 和 SEED_DEMO_PASSWORD。
- 在 server/.env 设置 JWT_SECRET 和 AI_ENCRYPTION_KEY。分别运行一次 `node -p "require('crypto').randomBytes(32).toString('hex')"`，使用两个不同的值。
- 两处 DATABASE_URL 保持相同。AI 配置初始关闭，需要在管理端配置自己的模型与密钥后启用。可先体验普通错题管理和复习。

```sh
npm --prefix db run db:setup
npm --prefix server run dev
# 新终端
npm run dev
```

Vite 将 /api 转发到本地 3001 端口。登录页的角色按钮只填入示例账号，密码由本机配置。

## 验证

`npm run build` 构建前端，`npm run test:client` 检查请求错误处理。启用演示数据并初始化独立测试库后运行 `npm --prefix server test`，覆盖认证、限流、角色权限、师生协作、家长绑定与密钥加密。测试会写入数据，请勿指向业务库。

本仓库整理自项目 master 源码，保留应用、迁移、测试和依赖锁文件。配置模板不含共享账号密钥、用户图片或数据库文件。
