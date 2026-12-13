// 系统管理（ENG-002 §3.8：E65–E80 + E31 标签迁移）。挂载于 /api/admin，经 withAuth + withAdmin。
const express = require('express')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const bcrypt = require('bcryptjs')
const config = require('../config')
const prisma = require('../prisma')
const ai = require('../services/ai')
const { ok, errors, parsePagination, listEnvelope, ApiError, errByCode } = require('../utils/response')
const { audit } = require('../utils/audit')
const { encryptSecret } = require('../utils/secretBox')
const { withAdmin } = require('../middleware/auth')
const gateway = require('../services/providers')

const router = express.Router()

router.use(withAdmin)

const AI_FEATURES = ['GENERAL', 'SHEET', 'OCR', 'PRACTICE']
const BACKUP_DIR = path.join(config.DATA_DIR, 'backups')
fs.mkdirSync(BACKUP_DIR, { recursive: true })

const BACKUP_TYPES = ['BACKUP_JSON', 'BACKUP_MD']
const BACKUP_SCOPES = ['all', 'entries', 'practice']
const BACKUP_VERSION = '2.1'
// mock 模型无真实账单，按固定单价折算，换真实上游后改读 ai_configs
const COST_PER_1K_TOKEN = 0.008
const BACKUP_KEEP = 10

// 前端 AI 配置页下拉里存的是「显示标签」，不是网关适配器枚举（历史原因，见 AIConfig.jsx）。
// 出入两端在此归一化，前端零改动：写入转枚举落库，读取还原标签回显。
// 注意 zhipu 未进前端下拉，用「OpenAI 兼容」+ 智谱端点即可走通（同一 OpenAI 兼容协议）。
const PROVIDER_ALIASES = {
  gemini: 'gemini',
  openai: 'openai',
  'openai 兼容': 'openai',
  openai兼容: 'openai',
  azure: 'azure',
  'azure openai': 'azure',
  zhipu: 'zhipu',
  智谱: 'zhipu',
  '智谱 glm': 'zhipu',
  glm: 'zhipu',
  // mock 不再是可选提供商（BUG-LWW-03 口径：不以 Mock 冒充真实结果），历史脏数据读侧原样回显
}
const PROVIDER_LABELS = {
  gemini: 'Gemini',
  openai: 'OpenAI 兼容',
  azure: 'Azure OpenAI',
  zhipu: '智谱 GLM',
}

/** 显示标签/枚举 → 适配器枚举；不认识返回 null（写入侧据此校验） */
function providerEnumOf(raw) {
  const key = String(raw ?? '').trim().toLowerCase()
  return PROVIDER_ALIASES[key] || null
}

/** 适配器枚举 → 显示标签；未知值原样返回（兼容历史脏数据） */
function providerLabelOf(raw) {
  const value = providerEnumOf(raw) || String(raw ?? '').trim()
  return PROVIDER_LABELS[value] || value
}

function timestamp() {
  const p = (n) => String(n).padStart(2, '0')
  const d = new Date()
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function dirSize(dir) {
  if (!fs.existsSync(dir)) return 0
  let total = 0
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    const st = fs.lstatSync(p)
    if (st.isDirectory()) total += dirSize(p)
    else if (st.isFile()) total += st.size
  }
  return total
}

/** backups 目录内受管文件（只认备份产物，其余一律不动） */
function backupFiles() {
  if (!fs.existsSync(BACKUP_DIR)) return []
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => /\.(db|json|md)$/.test(f))
    .map((f) => {
      const p = path.join(BACKUP_DIR, f)
      return { name: f, path: p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtime }
    })
    .sort((a, b) => (a.mtime > b.mtime ? -1 : 1))
}

function backupUsageBytes() {
  return backupFiles().reduce((s, f) => s + f.size, 0)
}

// 备份产物最多保留 BACKUP_KEEP 份（从最旧删起）；E76 的 .db 快照不在清理范围
function pruneBackups() {
  const stale = backupFiles().filter((f) => !f.name.endsWith('.db')).slice(BACKUP_KEEP)
  return Promise.all(
    stale.map(async (f) => {
      await prisma.dataTask.deleteMany({ where: { artifactPath: f.path } })
      fs.rmSync(f.path, { force: true })
    })
  )
}

// E65 GET /api/admin/ai-config —— 四用途配置（Key 掩码，密文不出库）
router.get('/ai-config', async (req, res, next) => {
  try {
    const rows = await prisma.aiConfig.findMany({ orderBy: { feature: 'asc' } })
    ok(res, {
      items: AI_FEATURES.map((feature) => {
        const c = rows.find((r) => r.feature === feature)
        return {
          feature,
          // 回显前端标签（库内存的是适配器枚举）
          provider: providerLabelOf(c?.provider),
          endpoint: c?.endpoint || '',
          apiKeyMasked: c?.encryptedApiKey ? '********（已配置）' : null,
          model: c?.model || '',
          timeout: c?.timeout ?? 180,
          costLimit: c?.costLimit ?? null,
          isActive: c?.isActive ?? false,
        }
      }),
    })
  } catch (e) {
    next(e)
  }
})

// E66 PATCH /api/admin/ai-config —— 更新 AI 配置（apiKey 存 AES-256-GCM 可逆密文，供网关真实调用解密）
router.patch('/ai-config', async (req, res, next) => {
  try {
    const { items } = req.body || {}
    if (!Array.isArray(items)) throw errors.validation('items 必须为数组', { field: 'items' })
    const updated = []
    for (const item of items) {
      if (!item || !item.feature || !AI_FEATURES.includes(item.feature)) {
        throw errors.validation('feature 取值不合法', { field: 'feature', allowed: AI_FEATURES })
      }
      const data = {}
      if (item.provider !== undefined) {
        // 归一化到网关适配器枚举：接受前端历史标签，但真正的错值（如 qwen）仍拦下，
        // 否则网关 adapters[provider] 取到 undefined
        const provider = providerEnumOf(item.provider)
        if (!provider) {
          throw errors.validation('provider 取值不合法', { field: 'provider', allowed: Object.values(PROVIDER_LABELS) })
        }
        data.provider = provider
      }
      if (item.endpoint !== undefined) data.endpoint = String(item.endpoint)
      if (item.apiKey) data.encryptedApiKey = encryptSecret(String(item.apiKey))
      if (item.model !== undefined) data.model = String(item.model)
      if (item.timeout !== undefined) {
        const t = Number(item.timeout)
        if (!Number.isFinite(t) || t < 1 || t > 600) throw errors.validation('timeout 取值不合法（1–600 秒）', { field: 'timeout' })
        data.timeout = Math.round(t)
      }
      if (item.costLimit !== undefined) {
        if (item.costLimit === null || item.costLimit === '') data.costLimit = null
        else {
          const cl = Number(item.costLimit)
          if (!Number.isFinite(cl) || cl < 0) throw errors.validation('costLimit 取值不合法（≥0）', { field: 'costLimit' })
          data.costLimit = Math.round(cl)
        }
      }
      if (item.isActive !== undefined) data.isActive = !!item.isActive
      updated.push(
        await prisma.aiConfig.upsert({
          where: { feature: item.feature },
          update: data,
          create: {
            feature: item.feature,
            provider: data.provider ?? 'mock',
            endpoint: data.endpoint ?? 'https://mock.local/v1/chat',
            model: data.model ?? ai.MOCK_MODEL,
            ...data,
          },
        })
      )
    }
    // 配置变更日志（需求行82）；只记 feature 清单，apiKey 不入审计
    await audit({ userId: req.user.id, action: 'ADMIN_AI_CONFIG_UPDATE', targetType: 'ai_config', message: `更新 AI 配置：${items.map((i) => i.feature).join(',')}`, req })
    // 响应掩码：密文不出库
    ok(res, updated.map((c) => ({
      feature: c.feature,
      // 回显前端标签（库内存的是适配器枚举）
      provider: providerLabelOf(c.provider),
      endpoint: c.endpoint,
      apiKeyMasked: c.encryptedApiKey ? '********（已配置）' : null,
      model: c.model,
      timeout: c.timeout,
      costLimit: c.costLimit ?? null,
      isActive: c.isActive,
    })))
  } catch (e) {
    next(e)
  }
})

// E67 POST /api/admin/ai-config/test —— 连通性测试：逐个提供商返回延迟/状态/错误
router.post('/ai-config/test', async (req, res, next) => {
  try {
    const { feature } = req.body || {}
    if (!feature || !AI_FEATURES.includes(feature)) {
      throw errors.validation('feature 取值不合法', { field: 'feature', allowed: AI_FEATURES })
    }
    const results = await gateway.testProviders(feature)
    ok(res, { feature, results })
  } catch (e) {
    next(e)
  }
})

// E68 GET /api/admin/prompts/{feature} —— 获取提示词模板
router.get('/prompts/:feature', async (req, res, next) => {
  try {
    const tpl = await prisma.promptTemplate.findFirst({ where: { feature: req.params.feature } })
    if (!tpl) throw errors.notFound('提示词模板不存在')
    ok(res, { feature: tpl.feature, name: tpl.name, content: tpl.content, isActive: tpl.isActive, updatedAt: tpl.updatedAt })
  } catch (e) {
    next(e)
  }
})

// E69 PATCH /api/admin/prompts/{feature} —— 修改提示词模板
router.patch('/prompts/:feature', async (req, res, next) => {
  try {
    const tpl = await prisma.promptTemplate.findFirst({ where: { feature: req.params.feature } })
    if (!tpl) throw errors.notFound('提示词模板不存在')
    const { content, name, isActive } = req.body || {}
    if (content !== undefined && !String(content).trim()) throw errors.validation('content 不能为空', { field: 'content' })
    const data = {}
    if (content !== undefined) data.content = String(content)
    if (name !== undefined) data.name = String(name)
    if (isActive !== undefined) data.isActive = !!isActive
    const updated = await prisma.promptTemplate.update({ where: { id: tpl.id }, data })
    ok(res, updated)
  } catch (e) {
    next(e)
  }
})

// E70 GET /api/admin/config/{key} —— 读取单键系统配置
router.get('/config/:key', async (req, res, next) => {
  try {
    const row = await prisma.appConfig.findUnique({ where: { key: req.params.key } })
    if (!row) throw errors.notFound('配置项不存在')
    ok(res, { key: row.key, value: row.value, updatedAt: row.updatedAt })
  } catch (e) {
    next(e)
  }
})

// E71 PATCH /api/admin/config/{key} —— 更新单键配置
router.patch('/config/:key', async (req, res, next) => {
  try {
    const row = await prisma.appConfig.findUnique({ where: { key: req.params.key } })
    if (!row) throw errors.notFound('配置项不存在')
    const { value } = req.body || {}
    if (value === undefined) throw errors.validation('value 不能为空', { field: 'value' })
    const v = typeof value === 'string' ? value : JSON.stringify(value)
    const updated = await prisma.appConfig.update({ where: { key: row.key }, data: { value: v } })
    // 开关/配置变更日志（需求行87）；仅注册开关记录新状态，其余键不记值以防敏感配置泄露
    await audit({
      userId: req.user.id,
      action: 'SYSTEM_CONFIG_UPDATE',
      targetType: 'config',
      targetId: row.key,
      message: row.key === 'registration_open' ? `开放注册开关变更为：${updated.value}` : `更新系统配置 ${row.key}`,
      req,
    })
    ok(res, { key: updated.key, value: updated.value, updatedAt: updated.updatedAt })
  } catch (e) {
    next(e)
  }
})

// E72 GET /api/admin/users —— 用户检索
router.get('/users', async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = {}
    if (req.query.q) {
      where.OR = [{ name: { contains: String(req.query.q) } }, { email: { contains: String(req.query.q) } }]
    }
    if (req.query.status === 'active') where.isActive = true
    else if (req.query.status === 'inactive') where.isActive = false
    if (req.query.role) where.role = String(req.query.role)
    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: pageSize,
        select: { id: true, name: true, email: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
      }),
      prisma.user.count({ where }),
    ])
    ok(res, listEnvelope(rows, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E73 PATCH /api/admin/users/{id}/status —— 启用/停用（超管保护：不可停用自己/超管）
router.patch('/users/:id/status', async (req, res, next) => {
  try {
    const { isActive } = req.body || {}
    if (typeof isActive !== 'boolean') throw errors.validation('isActive 必须为布尔值', { field: 'isActive' })
    const user = await prisma.user.findUnique({ where: { id: req.params.id } })
    if (!user) throw errors.notFound('用户不存在')
    if (!isActive) {
      if (user.id === req.user.id) throw errors.forbidden('不能停用当前登录的管理员自己')
      if (user.role === 'ADMIN') throw errors.forbidden('超级管理员账号不可停用')
    }
    const updated = await prisma.user.update({ where: { id: user.id }, data: { isActive } })
    await audit({ userId: req.user.id, action: isActive ? 'ADMIN_USER_ENABLE' : 'ADMIN_USER_DISABLE', targetType: 'user', targetId: user.id, message: `管理员${isActive ? '启用' : '停用'}用户 ${user.email}`, req })
    ok(res, { id: updated.id, name: updated.name, email: updated.email, role: updated.role, isActive: updated.isActive })
  } catch (e) {
    next(e)
  }
})

// E74 DELETE /api/admin/users/{id} —— 删除用户（超管保护 + 级联 + 审计）
router.delete('/users/:id', async (req, res, next) => {
  try {
    if (req.params.id === req.user.id) throw errors.forbidden('不能删除当前登录的管理员自己')
    const user = await prisma.user.findUnique({ where: { id: req.params.id } })
    if (!user) throw errors.notFound('用户不存在')
    if (user.role === 'ADMIN') throw errors.forbidden('超级管理员账号不可删除')
    await prisma.user.delete({ where: { id: user.id } })
    await audit({ userId: req.user.id, action: 'ADMIN_USER_DELETE', targetType: 'user', targetId: user.id, message: `管理员删除用户 ${user.email}`, req, level: 'WARN' })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// E75 GET /api/admin/logs —— 脱敏日志/错误记录
router.get('/logs', async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = {}
    if (req.query.level) where.level = String(req.query.level).toUpperCase()
    if (req.query.from || req.query.to) {
      where.createdAt = {}
      if (req.query.from) where.createdAt.gte = new Date(String(req.query.from))
      if (req.query.to) where.createdAt.lte = new Date(String(req.query.to))
    }
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: pageSize,
        select: { id: true, level: true, action: true, message: true, userId: true, createdAt: true },
      }),
      prisma.auditLog.count({ where }),
    ])
    ok(res, listEnvelope(rows, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

/** 目标路径必须仍在指定根目录内（E76/E117 之类的产物路径都由本文件拼装） */
function insideRoot(root, target) {
  const base = path.resolve(root)
  const full = path.resolve(target)
  return full === base || full.startsWith(base + path.sep)
}

/** 备份产物文件名白名单：本文件生成的 `backup-<ts>.db` / `reset-snapshot-<ts>.json` */
const RESET_BACKUP_NAME = /^(backup|reset-snapshot)-[0-9A-Za-z-]+\.(db|json)$/

/**
 * SQLite 库文件定位（E76 重置前快照用）。
 * Prisma 的 `file:` URL 相对 schema.prisma 所在目录解析，而 server 进程的工作目录是 server/，
 * 直接按 cwd 判 existsSync 会「静默跳过备份」（TC-419 / LQR-08）。
 * 只在三个固定根目录（cwd / 仓库根 / 仓库根/db[/prisma]）下探测，且只接受 *.db 文件名。
 */
function resolveSqliteFile(url) {
  const raw = String(url).replace(/^file:/, '')
  if (!raw) return null
  // 绝对路径来自部署自身的 DATABASE_URL（非请求输入），只校验扩展名与存在性
  if (path.isAbsolute(raw)) return /\.db$/i.test(raw) && fs.existsSync(raw) ? raw : null
  if (!/^[\w./\\-]+\.db$/i.test(raw)) return null
  const repoRoot = path.resolve(__dirname, '..', '..', '..') // server/src/routes → 仓库根
  const roots = [process.cwd(), repoRoot, path.join(repoRoot, 'db'), path.join(repoRoot, 'db', 'prisma')]
  for (const root of roots) {
    const candidate = path.resolve(root, raw)
    if (insideRoot(root, candidate) && fs.existsSync(candidate)) return candidate
  }
  return null
}

/** 重置前备份：SQLite 拷库文件，PG 落逻辑 JSON 快照；产物不存在或为空一律视为失败并中止重置 */
async function createResetBackup() {
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const sqliteFile = config.DATABASE_URL.startsWith('file:') ? resolveSqliteFile(config.DATABASE_URL) : null
  const backupFile = sqliteFile ? `backup-${ts}.db` : `reset-snapshot-${ts}.json`
  if (!RESET_BACKUP_NAME.test(backupFile)) throw errByCode('COMMON_VALIDATION', '备份产物命名非法，已中止重置')
  const backupPath = path.join(BACKUP_DIR, backupFile)
  if (!insideRoot(BACKUP_DIR, backupPath)) throw errByCode('COMMON_VALIDATION', '备份产物路径越界，已中止重置')
  if (sqliteFile) {
    fs.copyFileSync(sqliteFile, backupPath)
  } else {
    fs.writeFileSync(backupPath, JSON.stringify(await collectBackup('all'), null, 2), 'utf8')
  }
  const sizeBytes = fs.existsSync(backupPath) ? fs.statSync(backupPath).size : 0
  if (!sizeBytes) {
    throw errByCode('COMMON_STORAGE_FULL', '重置前备份未落盘，已中止重置以保证可回滚')
  }
  return { backupFile, backupPath, sizeBytes, sqlite: !!sqliteFile }
}

// E76 POST /api/admin/system/reset —— 系统重置（confirmWord，先备份）
router.post('/system/reset', async (req, res, next) => {
  try {
    const { confirmWord } = req.body || {}
    if (confirmWord !== 'RESET') throw errors.validation('confirmWord 必须为 RESET', { field: 'confirmWord' })

    // 1) 重置前备份：产物必须真实落盘，否则中止（禁止「假备份」后清库）
    const backup = await createResetBackup()
    // JSON 快照登记进备份台账，E80 备份历史可见并可下载；.db 快照由目录清单直接列出，不重复登记
    if (!backup.sqlite) {
      await prisma.dataTask.create({
        data: {
          userId: req.user.id,
          type: 'BACKUP_JSON',
          status: 'DONE',
          progress: 100,
          artifactPath: backup.backupPath,
          artifactName: backup.backupFile,
          sizeBytes: backup.sizeBytes,
          completedAt: new Date(),
        },
      })
    }

    // 2) 清业务数据（保留 users / app_configs / prompt_templates / api_credentials / audit_logs / 备份任务）
    await prisma.$transaction(async (tx) => {
      await tx.entryTag.deleteMany({})
      await tx.reviewLog.deleteMany({})
      await tx.practiceRecord.deleteMany({})
      await tx.sheetQuestion.deleteMany({})
      await tx.sheetPage.deleteMany({})
      await tx.sheetSession.deleteMany({})
      await tx.wrongEntry.deleteMany({})
      await tx.entryImage.deleteMany({})
      await tx.notebook.deleteMany({})
      await tx.tag.deleteMany({ where: { userId: { not: null } } }) // 自定义标签清除，系统标签保留
      await tx.aiCallLog.deleteMany({})
      await tx.dataTask.deleteMany({ where: { type: { notIn: BACKUP_TYPES } } })
    })

    const resetAt = new Date()
    await audit({ userId: req.user.id, action: 'SYSTEM_RESET', targetType: 'system', level: 'WARN', message: `系统重置完成，备份 ${backup.backupFile}（${backup.sizeBytes} B）`, req })
    ok(res, { backupId: backup.backupFile, sizeBytes: backup.sizeBytes, resetAt })
  } catch (e) {
    next(e)
  }
})

// E77 GET /api/admin/credentials —— 外部凭证列表
router.get('/credentials', async (req, res, next) => {
  try {
    const rows = await prisma.apiCredential.findMany({ orderBy: { createdAt: 'desc' } })
    ok(res, {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        accessKeyId: r.accessKeyId,
        status: r.status,
        createdAt: r.createdAt,
        lastUsedAt: r.lastUsedAt,
      })),
    })
  } catch (e) {
    next(e)
  }
})

// E78 POST /api/admin/credentials —— 新建凭证（secret 仅创建时返回一次）
router.post('/credentials', async (req, res, next) => {
  try {
    const { name, secret } = req.body || {}
    if (!name || !String(name).trim()) throw errors.validation('name 不能为空', { field: 'name' })
    if (!secret || String(secret).length < 8) throw errors.validation('secret 至少 8 位', { field: 'secret' })
    const accessKeyId = `AK-${crypto.randomBytes(6).toString('hex').toUpperCase()}`
    const cred = await prisma.apiCredential.create({
      data: {
        name: String(name).trim(),
        accessKeyId,
        encryptedSecret: await bcrypt.hash(String(secret), 10),
      },
    })
    await audit({ userId: req.user.id, action: 'ADMIN_CREDENTIAL_CREATE', targetType: 'credential', targetId: cred.id, message: `创建凭证 ${accessKeyId}`, req })
    ok(res, { id: cred.id, accessKeyId, secret: String(secret) }, 201)
  } catch (e) {
    next(e)
  }
})

// E79 POST /api/admin/credentials/{id}/revoke —— 吊销凭证
router.post('/credentials/:id/revoke', async (req, res, next) => {
  try {
    const cred = await prisma.apiCredential.findUnique({ where: { id: req.params.id } })
    if (!cred) throw errors.notFound('凭证不存在')
    const revokedAt = new Date()
    await prisma.apiCredential.update({ where: { id: cred.id }, data: { status: 'REVOKED', revokedAt } })
    await audit({ userId: req.user.id, action: 'ADMIN_CREDENTIAL_REVOKE', targetType: 'credential', targetId: cred.id, message: `吊销凭证 ${cred.accessKeyId}`, req, level: 'WARN' })
    ok(res, { id: cred.id, status: 'REVOKED', revokedAt })
  } catch (e) {
    next(e)
  }
})

// E80 GET /api/admin/backups —— 备份记录（任务表 + backups 目录清单）
router.get('/backups', async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const rows = await prisma.dataTask.findMany({ where: { type: { in: BACKUP_TYPES } }, orderBy: { createdAt: 'desc' } })
    const dbFiles = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.db'))
      .map((f) => {
        const st = fs.statSync(path.join(BACKUP_DIR, f))
        return { id: f, type: 'SYSTEM_BACKUP', status: 'DONE', sizeBytes: st.size, createdAt: st.mtime }
      })
    const items = [
      ...rows.map((t) => ({ id: t.id, type: t.type, status: t.status, sizeBytes: t.sizeBytes, createdAt: t.createdAt, artifactName: t.artifactName })),
      ...dbFiles,
    ].sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1))
    ok(res, listEnvelope(items.slice(offset, offset + pageSize), items.length, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// —— 管理能力补齐（E115–E121）——

async function collectBackup(scope) {
  const data = { version: BACKUP_VERSION, generatedAt: new Date().toISOString(), scope }
  const counts = {}

  // 用户与配置：口令密文、家长码、AI Key 密文一律不出库
  if (scope === 'all') {
    const [users, appConfigs, aiConfigs, prompts] = await Promise.all([
      prisma.user.findMany({
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, email: true, role: true, isActive: true, mustChangePassword: true, lastLoginAt: true, createdAt: true },
      }),
      prisma.appConfig.findMany({ orderBy: { key: 'asc' } }),
      prisma.aiConfig.findMany({ orderBy: { feature: 'asc' }, select: { feature: true, provider: true, endpoint: true, model: true, timeout: true, isActive: true } }),
      prisma.promptTemplate.findMany({ orderBy: { feature: 'asc' } }),
    ])
    data.users = users
    data.appConfigs = appConfigs
    data.aiConfigs = aiConfigs
    data.promptTemplates = prompts
    counts.users = users.length
  }

  if (scope === 'all' || scope === 'entries') {
    const [notebooks, entries, tags] = await Promise.all([
      prisma.notebook.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.wrongEntry.findMany({
        orderBy: { createdAt: 'asc' },
        include: { tags: { include: { tag: { select: { id: true, name: true } } } }, images: { select: { id: true, kind: true, sha256: true, sortOrder: true } } },
      }),
      prisma.tag.findMany({ orderBy: { createdAt: 'asc' } }),
    ])
    data.notebooks = notebooks
    data.entries = entries.map((e) => ({
      ...e,
      tags: e.tags.map((t) => t.tag),
      images: e.images,
    }))
    data.tags = tags
    counts.notebooks = notebooks.length
    counts.entries = entries.length
    counts.tags = tags.length
  }

  if (scope === 'all' || scope === 'practice') {
    const [practice, reviews] = await Promise.all([
      prisma.practiceRecord.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.reviewLog.findMany({ orderBy: { reviewedAt: 'asc' } }),
    ])
    data.practiceRecords = practice
    data.reviewLogs = reviews
    counts.practiceRecords = practice.length
    counts.reviewLogs = reviews.length
  }

  if (scope === 'all') {
    const [classes, members, assignments, submissions, bindings] = await Promise.all([
      prisma.class.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.classMember.findMany({ orderBy: { joinedAt: 'asc' } }),
      prisma.assignment.findMany({ orderBy: { createdAt: 'asc' }, include: { classes: true } }),
      prisma.assignmentSubmission.findMany({ orderBy: { submittedAt: 'asc' }, include: { images: true } }),
      prisma.parentBinding.findMany({ orderBy: { requestedAt: 'asc' } }),
    ])
    data.classes = classes
    data.classMembers = members
    data.assignments = assignments
    data.submissions = submissions
    data.parentBindings = bindings
    counts.classes = classes.length
    counts.assignments = assignments.length
    counts.submissions = submissions.length
    counts.parentBindings = bindings.length
  }

  data.counts = counts
  return data
}

function renderBackupMarkdown(data) {
  const lines = [`# AI 错题本全量备份`, '', `- 版本：${data.version}`, `- 范围：${data.scope}`, `- 生成时间：${data.generatedAt}`, '']
  lines.push('## 数量', '')
  for (const [k, v] of Object.entries(data.counts || {})) lines.push(`- ${k}：${v}`)
  if (data.entries?.length) {
    lines.push('', '## 错题', '')
    for (const e of data.entries) {
      lines.push(`### ${e.stem.split('\n')[0] || '（无题干）'}`)
      lines.push(`- 学科：${e.subject || '未分类'}｜掌握度：${e.mastery}｜错误状态：${e.errorStatus}`)
      if (e.answer) lines.push(`- 答案：${e.answer}`)
      if (e.analysis) lines.push(`- 解析：${e.analysis}`)
      const names = (e.tags || []).map((t) => t.name).join('、')
      if (names) lines.push(`- 标签：${names}`)
      lines.push('')
    }
  }
  if (data.practiceRecords?.length) {
    lines.push('', '## 练习记录', '')
    for (const p of data.practiceRecords) {
      lines.push(`- ${p.createdAt.toISOString()}｜${p.difficulty}｜${p.result || '未判定'}｜${p.stem.split('\n')[0]}`)
    }
  }
  if (data.users?.length) {
    lines.push('', '## 用户', '')
    for (const u of data.users) lines.push(`- ${u.name} <${u.email}>｜${u.role}｜${u.isActive ? '启用' : '停用'}`)
  }
  return lines.join('\n')
}

async function runBackup(taskId) {
  const task = await prisma.dataTask.findUnique({ where: { id: taskId } })
  if (!task) return
  try {
    const meta = JSON.parse(task.precheckMeta || '{}')
    const data = await collectBackup(meta.scope || 'all')
    const ext = task.type === 'BACKUP_MD' ? 'md' : 'json'
    const filePath = path.join(BACKUP_DIR, `${task.id}.${ext}`)
    fs.writeFileSync(filePath, ext === 'json' ? JSON.stringify(data, null, 2) : renderBackupMarkdown(data), 'utf8')
    const sizeBytes = fs.statSync(filePath).size
    if (backupUsageBytes() > config.MAX_BACKUP_BYTES) {
      fs.rmSync(filePath, { force: true })
      throw errByCode('COMMON_STORAGE_FULL', '备份目录配额不足，请清理历史备份')
    }
    await prisma.dataTask.update({
      where: { id: taskId },
      data: { status: 'DONE', progress: 100, artifactPath: filePath, artifactName: meta.name || `备份-${timestamp()}.${ext}`, sizeBytes, completedAt: new Date() },
    })
    await pruneBackups()
  } catch (e) {
    await prisma.dataTask.update({
      where: { id: taskId },
      data: { status: 'FAILED', errorCode: e.code || 'COMMON_UPSTREAM', completedAt: new Date() },
    })
  }
}

/** 备份/快照类文件的物理路径：只认 backups 目录内的受管文件（防目录穿越） */
function resolveBackupPath(id) {
  const hit = backupFiles().find((f) => f.name === id)
  return hit ? hit.path : null
}

// E115 GET /api/admin/overview —— 管理概览聚合
router.get('/overview', async (req, res, next) => {
  try {
    const dayStart = new Date()
    dayStart.setHours(0, 0, 0, 0)
    const weekStart = new Date(dayStart.getTime() - 6 * 86400000)
    const [totalUsers, activeToday, activeWeek, newUsersToday, totalEntries, pendingTasks, aiAgg, aiCached, entryRows, aiRows] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { lastLoginAt: { gte: dayStart } } }),
      prisma.user.count({ where: { lastLoginAt: { gte: weekStart } } }),
      prisma.user.count({ where: { createdAt: { gte: dayStart } } }),
      prisma.wrongEntry.count(),
      prisma.dataTask.count({ where: { status: { in: ['PENDING', 'RUNNING'] } } }),
      prisma.aiCallLog.aggregate({ _count: { id: true }, _sum: { promptTokens: true, completionTokens: true } }),
      prisma.aiCallLog.count({ where: { isCached: true } }),
      prisma.wrongEntry.findMany({ where: { createdAt: { gte: weekStart } }, select: { createdAt: true } }),
      prisma.aiCallLog.findMany({ where: { createdAt: { gte: weekStart } }, select: { createdAt: true } }),
    ])
    const count = aiAgg._count.id
    const tokens = (aiAgg._sum.promptTokens || 0) + (aiAgg._sum.completionTokens || 0)
    // 近 7 天趋势：按天分桶。groupBy 的日期表达式两边库不同形，改为取回时间列在应用层归桶（双库同结果）
    const bucket = (rows) => {
      const map = new Map()
      rows.forEach((r) => {
        const d = new Date(r.createdAt)
        d.setHours(0, 0, 0, 0)
        const key = d.getTime()
        map.set(key, (map.get(key) || 0) + 1)
      })
      return map
    }
    const entryByDay = bucket(entryRows)
    const aiByDay = bucket(aiRows)
    const trend = []
    for (let i = 6; i >= 0; i--) {
      const day = new Date(dayStart.getTime() - i * 86400000)
      const key = day.getTime()
      trend.push({
        date: new Date(day.getFullYear(), day.getMonth(), day.getDate()).toISOString().slice(0, 10),
        entries: entryByDay.get(key) || 0,
        ai: aiByDay.get(key) || 0,
      })
    }
    ok(res, {
      totalUsers,
      activeToday,
      activeWeek,
      newUsersToday,
      totalEntries,
      entriesToday: entryByDay.get(dayStart.getTime()) || 0,
      aiCalls: {
        count,
        tokens,
        cost: Math.round((tokens / 1000) * COST_PER_1K_TOKEN * 100) / 100,
        cacheHitRate: count ? Math.round((aiCached / count) * 1000) / 10 : 0,
      },
      pendingTasks,
      storageUsedBytes: dirSize(config.UPLOAD_DIR) + dirSize(config.DATA_DIR),
      trend,
    })
  } catch (e) {
    next(e)
  }
})

// E116 POST /api/admin/backups —— 创建全量备份任务（异步执行，完成后 E80/E117 可下载）
router.post('/backups', async (req, res, next) => {
  try {
    const { scope = 'all', format = 'JSON', name = null } = req.body || {}
    if (!BACKUP_SCOPES.includes(scope)) throw errors.validation('scope 取值不合法', { field: 'scope', allowed: BACKUP_SCOPES })
    const fmt = String(format).toUpperCase()
    if (!['JSON', 'MD'].includes(fmt)) throw errors.validation('format 取值不合法', { field: 'format', allowed: ['JSON', 'MD'] })
    if (backupUsageBytes() >= config.MAX_BACKUP_BYTES) throw errByCode('COMMON_STORAGE_FULL', '备份目录配额已满，请先删除历史备份')

    const type = fmt === 'MD' ? 'BACKUP_MD' : 'BACKUP_JSON'
    // 备份参数借用 data_tasks.precheck_meta（该列本就是「任务元数据 JSON 文本」），避免为此加列
    const task = await prisma.dataTask.create({
      data: { userId: req.user.id, type, status: 'PENDING', progress: 0, precheckMeta: JSON.stringify({ scope, name: name ? String(name) : null }) },
    })
    setImmediate(() => { runBackup(task.id) })
    ok(res, { id: task.id, type: task.type, status: task.status, sizeBytes: null, createdAt: task.createdAt }, 201)
  } catch (e) {
    next(e)
  }
})

// E117 GET /api/admin/backups/{id}/download —— 下载备份文件
router.get('/backups/:id/download', async (req, res, next) => {
  try {
    const task = await prisma.dataTask.findFirst({ where: { id: req.params.id, type: { in: BACKUP_TYPES } } })
    const looseFile = task ? null : resolveBackupPath(req.params.id)
    if (!task && !looseFile) throw errors.notFound('备份不存在')
    if (task && task.status !== 'DONE') throw errors.conflict('备份任务尚未完成')
    const filePath = task ? task.artifactPath : looseFile
    if (!filePath || !fs.existsSync(filePath)) throw errors.notFound('备份文件已缺失')
    res.download(filePath, task?.artifactName || path.basename(filePath))
  } catch (e) {
    next(e)
  }
})

// E118 DELETE /api/admin/backups/{id} —— 删除备份记录与文件
router.delete('/backups/:id', async (req, res, next) => {
  try {
    const task = await prisma.dataTask.findFirst({ where: { id: req.params.id, type: { in: BACKUP_TYPES } } })
    if (task) {
      if (task.artifactPath) fs.rmSync(task.artifactPath, { force: true })
      await prisma.dataTask.delete({ where: { id: task.id } })
      await audit({ userId: req.user.id, action: 'ADMIN_BACKUP_DELETE', targetType: 'backup', targetId: task.id, message: `删除备份 ${task.artifactName || task.id}`, req })
      return ok(res, null, 204)
    }
    const filePath = resolveBackupPath(req.params.id)
    if (!filePath) throw errors.notFound('备份不存在')
    fs.rmSync(filePath, { force: true })
    await audit({ userId: req.user.id, action: 'ADMIN_BACKUP_DELETE', targetType: 'backup', targetId: req.params.id, message: `删除备份文件 ${req.params.id}`, req })
    return ok(res, null, 204)
  } catch (e) {
    return next(e)
  }
})

// E119 GET /api/admin/ai-cache —— AI 结果缓存观测
router.get('/ai-cache', async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const feature = req.query.feature ? String(req.query.feature).toUpperCase() : null
    if (feature && !AI_FEATURES.includes(feature)) throw errors.validation('feature 取值不合法', { field: 'feature', allowed: AI_FEATURES })
    const q = req.query.q ? String(req.query.q).toLowerCase() : null
    const all = ai.cacheEntries()
    const filtered = all
      .filter((c) => (!feature || c.feature === feature) && (!q || c.cacheKey.toLowerCase().includes(q)))
      .sort((a, b) => (a.lastHitAt > b.lastHitAt ? -1 : 1))
    const [totalCalls, hitCalls] = await Promise.all([prisma.aiCallLog.count(), prisma.aiCallLog.count({ where: { isCached: true } })])
    ok(res, {
      items: filtered.slice(offset, offset + pageSize),
      total: filtered.length,
      page,
      pageSize,
      stats: {
        entries: all.length,
        bytes: all.reduce((s, c) => s + c.bytes, 0),
        hitRate: totalCalls ? Math.round((hitCalls / totalCalls) * 1000) / 10 : 0,
      },
    })
  } catch (e) {
    next(e)
  }
})

// E120 POST /api/admin/cache/clear —— 清理 AI 结果缓存
router.post('/cache/clear', async (req, res, next) => {
  try {
    const { olderThanDays, feature = null } = req.body || {}
    // 未显式传截止天数时按系统配置 cache_retention_days 取，管理端「缓存保留期」开关因此有真实作用面
    const configured = await ai.getConfig('cache_retention_days')
    const days = olderThanDays === undefined || olderThanDays === null
      ? (configured === null ? 30 : Number(configured))
      : Number(olderThanDays)
    if (!Number.isInteger(days) || days < 0 || days > 3650) throw errors.validation('olderThanDays 取值不合法（0–3650 整数）', { field: 'olderThanDays' })
    const feat = feature ? String(feature).toUpperCase() : null
    if (feat && !AI_FEATURES.includes(feat)) throw errors.validation('feature 取值不合法', { field: 'feature', allowed: AI_FEATURES })
    const result = ai.cacheClear({ olderThanDays: days, feature: feat })
    await audit({ userId: req.user.id, action: 'ADMIN_CACHE_CLEAR', targetType: 'cache', message: `清理 AI 缓存 ${result.removed} 条，释放 ${result.freedBytes} 字节`, req })
    ok(res, result)
  } catch (e) {
    next(e)
  }
})

// E121 DELETE /api/admin/logs —— 按条件清理审计/错误日志
router.delete('/logs', async (req, res, next) => {
  try {
    const level = req.query.level ? String(req.query.level).toUpperCase() : null
    if (level && !['INFO', 'WARN', 'ERROR'].includes(level)) throw errors.validation('level 取值不合法', { field: 'level', allowed: ['INFO', 'WARN', 'ERROR'] })
    let before = null
    if (req.query.before) {
      before = new Date(String(req.query.before))
      if (Number.isNaN(before.getTime())) throw errors.validation('before 需为 ISO 8601 时间', { field: 'before' })
    }
    if (!before && !level) throw errors.validation('至少提供 before 或 level 之一，拒绝无条件清空日志')
    const where = {}
    if (before) where.createdAt = { lt: before }
    if (level) where.level = level
    const removed = await prisma.auditLog.deleteMany({ where })
    await audit({
      userId: req.user.id,
      action: 'ADMIN_LOG_CLEAN',
      targetType: 'log',
      level: 'WARN',
      message: `清理日志 ${removed.count} 条（${before ? `早于 ${before.toISOString()}` : ''}${before && level ? ' 且 ' : ''}${level || ''}）`,
      req,
    })
    ok(res, { removed: removed.count })
  } catch (e) {
    next(e)
  }
})

// E31 POST /api/admin/tags/merge —— 标签迁移（先预览后执行）
router.post('/tags/merge', async (req, res, next) => {
  try {
    const { sourceTagId, targetTagId, preview = true } = req.body || {}
    if (!sourceTagId || !targetTagId) throw errors.validation('缺少 sourceTagId/targetTagId', { field: 'sourceTagId' })
    if (sourceTagId === targetTagId) throw errors.validation('source 与 target 不能相同')
    const source = await prisma.tag.findUnique({ where: { id: sourceTagId } })
    const target = await prisma.tag.findUnique({ where: { id: targetTagId } })
    if (!source || !target) throw errors.notFound('源标签或目标标签不存在')

    const affectedEntries = await prisma.entryTag.count({ where: { tagId: sourceTagId } })
    let moved = 0
    if (!preview) {
      moved = await prisma.$transaction(async (tx) => {
        const links = await tx.entryTag.findMany({ where: { tagId: sourceTagId } })
        let count = 0
        for (const link of links) {
          const dup = await tx.entryTag.findFirst({ where: { entryId: link.entryId, tagId: targetTagId } })
          if (dup) continue
          await tx.entryTag.update({ where: { id: link.id }, data: { tagId: targetTagId } })
          count += 1
        }
        await tx.tag.update({ where: { id: targetTagId }, data: { entryCount: { increment: count } } })
        // 源标签删除，其下剩余 entry_tags（重复项）由级联清除
        await tx.tag.delete({ where: { id: sourceTagId } })
        return count
      })
      await audit({ userId: req.user.id, action: 'ADMIN_TAG_MERGE', targetType: 'tag', targetId: targetTagId, message: `标签 ${source.name} 并入 ${target.name}，迁移 ${moved} 条`, req })
    }
    ok(res, { preview: !!preview, affectedEntries, moved })
  } catch (e) {
    next(e)
  }
})

module.exports = router
