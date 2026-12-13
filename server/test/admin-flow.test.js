// 管理能力补齐集成测试（M6 验收：E115–E122 概览/备份/缓存/日志/单条练习删除）
// 沿用 M3–M5 的做法：不装 supertest，进程内起临时端口 + Node 24 内置 fetch；令牌现场签发避开登录限流。
process.env.NODE_ENV = 'test'
// 备份配额压到 5MB，让 E116 的 507 分支可用一个填充文件确定性触发
process.env.MAX_BACKUP_BYTES = String(5 * 1024 * 1024)
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const jwt = require('jsonwebtoken')
const prisma = require('../src/prisma')
const config = require('../src/config')
const ai = require('../src/services/ai')
const app = require('../src/index')
const { ERROR_CODES } = require('../src/utils/response')

const BACKUP_DIR = path.join(config.DATA_DIR, 'backups')
const QUOTA_FILE = path.join(BACKUP_DIR, 'quota-filler.json')
// 合成日志一律放在 2020-01-01，清理断言只可能命中这三条，绝不误删真实审计流水
const PAST = new Date('2020-01-01T00:00:00.000Z')
const PAST_BOUND = new Date('2020-01-02T00:00:00.000Z')

let server
let base
const tokens = {}
const owned = { taskIds: [], auditIds: [], practiceIds: [] }
let tempAdminId = null

async function signIn(email) {
  const user = await prisma.user.findUnique({ where: { email } })
  assert.ok(user, `种子账号缺失：${email}`)
  return { id: user.id, token: jwt.sign({ sub: user.id, role: user.role, name: user.name }, config.JWT_SECRET, { expiresIn: '1h' }) }
}

async function api(method, pathName, { token, body, headers = {} } = {}) {
  const h = { ...headers }
  if (token) h.Authorization = `Bearer ${token}`
  if (body !== undefined) h['Content-Type'] = 'application/json'
  const res = await fetch(`${base}${pathName}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed, headers: res.headers, text }
}

async function expectCode(method, pathName, code, opts, note = '') {
  const res = await api(method, pathName, opts)
  assert.equal(res.body && res.body.code, code, `${method} ${pathName} ${note}：期望 ${code}，实得 ${res.status} ${JSON.stringify(res.body)}`)
  assert.equal(res.status, ERROR_CODES[code], `${method} ${pathName} HTTP 状态需取自 §2.4 注册表`)
  return res
}

async function waitBackup(id, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const res = await api('GET', '/api/admin/backups?pageSize=100', { token: tokens.admin })
    const row = res.body.items.find((b) => b.id === id)
    if (row && row.status !== 'PENDING' && row.status !== 'RUNNING') return row
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.fail(`备份任务 ${id} 超时仍未结束`)
}

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  base = `http://127.0.0.1:${server.address().port}`
  // 种子 admin@localhost 带 mustChangePassword=true（首登强制改密），会 428 挡住所有管理端点；
  // 故本期临时建一个免改密的管理员，after 里整行删掉，种子账号状态不动。
  const tempAdmin = await prisma.user.create({
    data: { email: 'm6-admin@example.com', passwordHash: 'test-only', name: 'M6 临时管理员', role: 'ADMIN' },
  })
  tempAdminId = tempAdmin.id
  tokens.adminId = tempAdmin.id
  tokens.admin = jwt.sign({ sub: tempAdmin.id, role: 'ADMIN', name: tempAdmin.name }, config.JWT_SECRET, { expiresIn: '1h' })
  const [teacher, student, other] = await Promise.all([
    signIn('teacher@example.com'), signIn('student@example.com'), signIn('wu@example.com'),
  ])
  tokens.teacher = teacher.token
  tokens.student = student.token
  tokens.studentId = student.id
  tokens.other = other.token
})

after(async () => {
  // 只清理本次新建的备份任务/文件、合成日志、练习记录与临时管理员
  const taskIds = owned.taskIds.filter(Boolean)
  if (taskIds.length) {
    const tasks = await prisma.dataTask.findMany({ where: { id: { in: taskIds } }, select: { artifactPath: true } })
    tasks.forEach((t) => t.artifactPath && fs.rmSync(t.artifactPath, { force: true }))
    await prisma.dataTask.deleteMany({ where: { id: { in: taskIds } } })
  }
  if (owned.auditIds.length) await prisma.auditLog.deleteMany({ where: { id: { in: owned.auditIds } } })
  if (owned.practiceIds.length) await prisma.practiceRecord.deleteMany({ where: { id: { in: owned.practiceIds } } })
  fs.rmSync(QUOTA_FILE, { force: true })
  if (tempAdminId) {
    await prisma.dataTask.deleteMany({ where: { userId: tempAdminId } })
    await prisma.auditLog.deleteMany({ where: { userId: tempAdminId } })
    await prisma.user.delete({ where: { id: tempAdminId } })
  }
  await prisma.$disconnect()
  server.close()
})

test('E66 provider 标签↔枚举双向归一化：前端标签可存、错值仍 422', async () => {
  const FEATURE = 'OCR'
  const snapshot = await prisma.aiConfig.findUnique({ where: { feature: FEATURE } })
  const restore = snapshot && {
    provider: snapshot.provider,
    endpoint: snapshot.endpoint,
    model: snapshot.model,
    isActive: snapshot.isActive,
    costLimit: snapshot.costLimit,
  }
  try {
    // 前端下拉的标签「OpenAI 兼容」应被归一化：库里落枚举 openai，响应回显标签
    const saved = await api('PATCH', '/api/admin/ai-config', {
      token: tokens.admin,
      body: {
        items: [{
          feature: FEATURE,
          provider: 'OpenAI 兼容',
          endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
          model: 'glm-4v-plus-0111',
          isActive: false,
        }],
      },
    })
    assert.equal(saved.status, 200)
    assert.equal(saved.body[0].provider, 'OpenAI 兼容', '响应需把枚举还原为前端标签')
    const row = await prisma.aiConfig.findUnique({ where: { feature: FEATURE } })
    assert.equal(row.provider, 'openai', '库里需落网关适配器枚举')
    assert.equal(row.model, 'glm-4v-plus-0111')

    // 读取侧同样回显标签，前端下拉才不会空选
    const list = await api('GET', '/api/admin/ai-config', { token: tokens.admin })
    assert.equal(list.body.items.find((i) => i.feature === FEATURE).provider, 'OpenAI 兼容')

    // 真正的错值（不在网关枚举内）仍要 422 拦下
    await expectCode('PATCH', '/api/admin/ai-config', 'COMMON_VALIDATION', {
      token: tokens.admin,
      body: { items: [{ feature: FEATURE, provider: 'qwen' }] },
    }, 'provider 必须归一化到网关适配器枚举')
  } finally {
    if (restore) await prisma.aiConfig.update({ where: { feature: FEATURE }, data: restore })
    else await prisma.aiConfig.deleteMany({ where: { feature: FEATURE } })
  }
})

test('E115–E121 非管理员一律 403，无令牌 401', async () => {
  const cases = [
    ['GET', '/api/admin/overview'],
    ['POST', '/api/admin/backups'],
    ['GET', '/api/admin/ai-cache'],
    ['POST', '/api/admin/cache/clear'],
    ['DELETE', '/api/admin/logs?before=2020-01-02T00:00:00.000Z'],
  ]
  for (const [method, p] of cases) {
    await expectCode(method, p, 'COMMON_FORBIDDEN', { token: tokens.teacher, body: method === 'POST' ? {} : undefined }, '教师不得进管理端点')
    await expectCode(method, p, 'COMMON_UNAUTHORIZED', { body: method === 'POST' ? {} : undefined }, '无令牌')
  }
})

test('E115 管理概览与库内计数逐项对齐', async () => {
  const res = await api('GET', '/api/admin/overview', { token: tokens.admin })
  assert.equal(res.status, 200)
  const b = res.body
  const dayStart = new Date()
  dayStart.setHours(0, 0, 0, 0)
  const [totalUsers, activeToday, totalEntries] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { lastLoginAt: { gte: dayStart } } }),
    prisma.wrongEntry.count(),
  ])
  assert.equal(b.totalUsers, totalUsers)
  assert.equal(b.activeToday, activeToday)
  assert.equal(b.totalEntries, totalEntries)
  assert.equal(typeof b.pendingTasks, 'number')
  assert.ok(b.aiCalls.count >= 0 && b.aiCalls.tokens >= 0)
  assert.ok(b.aiCalls.cost >= 0 && b.aiCalls.cacheHitRate >= 0 && b.aiCalls.cacheHitRate <= 100)

  // storageUsedBytes 必须真的度量到磁盘：写 4096 字节的探针文件，读数应同步增加
  const probe = path.join(BACKUP_DIR, 'm6-storage-probe.json')
  fs.writeFileSync(probe, Buffer.alloc(4096))
  try {
    const after = await api('GET', '/api/admin/overview', { token: tokens.admin })
    assert.equal(after.body.storageUsedBytes - b.storageUsedBytes, 4096)
  } finally {
    fs.rmSync(probe, { force: true })
  }
})

test('E116→E80→E117 备份任务异步完成并可下载，且产物不含密文', async () => {
  const created = await api('POST', '/api/admin/backups', { token: tokens.admin, body: { scope: 'all', format: 'JSON', name: 'M6 全量备份.json' } })
  assert.equal(created.status, 201)
  assert.match(created.body.id, /^[\w-]+$/)
  assert.equal(created.body.type, 'BACKUP_JSON')
  assert.equal(created.body.status, 'PENDING')
  owned.taskIds.push(created.body.id)

  const done = await waitBackup(created.body.id)
  assert.equal(done.status, 'DONE')
  assert.ok(done.sizeBytes > 0)

  const listRes = await api('GET', '/api/admin/backups?pageSize=100', { token: tokens.admin })
  assert.ok(listRes.body.items.some((b) => b.id === created.body.id), 'E80 需能列出备份任务')

  const dl = await api('GET', `/api/admin/backups/${created.body.id}/download`, { token: tokens.admin })
  assert.equal(dl.status, 200)
  assert.match(dl.headers.get('content-disposition') || '', /attachment/)
  const payload = JSON.parse(dl.text)
  assert.equal(payload.scope, 'all')
  assert.ok(payload.counts.users > 0 && payload.counts.entries > 0)
  for (const leak of ['passwordHash', 'encryptedApiKey', 'encryptedSecret', 'parentCode']) {
    assert.ok(!dl.text.includes(leak), `备份产物不得包含 ${leak}`)
  }
})

test('E116 scope/format 变体：entries 与 practice 的 MD 产物', async () => {
  const md = await api('POST', '/api/admin/backups', { token: tokens.admin, body: { scope: 'practice', format: 'md' } })
  assert.equal(md.status, 201)
  owned.taskIds.push(md.body.id)
  const done = await waitBackup(md.body.id)
  assert.equal(done.type, 'BACKUP_MD')
  const dl = await api('GET', `/api/admin/backups/${md.body.id}/download`, { token: tokens.admin })
  assert.ok(dl.text.startsWith('# AI 错题本全量备份'), 'MD 产物应有标题')

  const entries = await api('POST', '/api/admin/backups', { token: tokens.admin, body: { scope: 'entries' } })
  assert.equal(entries.status, 201)
  owned.taskIds.push(entries.body.id)
  await waitBackup(entries.body.id)
  const body = JSON.parse((await api('GET', `/api/admin/backups/${entries.body.id}/download`, { token: tokens.admin })).text)
  assert.ok(!('users' in body), 'scope=entries 不应带出用户表')
  assert.ok(Array.isArray(body.entries))

  await expectCode('POST', '/api/admin/backups', 'COMMON_VALIDATION', { token: tokens.admin, body: { scope: 'nope' } }, 'scope 枚举')
  await expectCode('POST', '/api/admin/backups', 'COMMON_VALIDATION', { token: tokens.admin, body: { format: 'XML' } }, 'format 枚举')
})

test('E116 配额已满 → 507，且不留下任务记录', async () => {
  fs.writeFileSync(QUOTA_FILE, Buffer.alloc(Number(process.env.MAX_BACKUP_BYTES), 0x78))
  const res = await expectCode('POST', '/api/admin/backups', 'COMMON_STORAGE_FULL', { token: tokens.admin, body: {} }, '配额')
  assert.equal(res.status, 507)
  const list = await api('GET', '/api/admin/backups?pageSize=100', { token: tokens.admin })
  assert.ok(!list.body.items.some((b) => b.status === 'PENDING'), '507 时不应留下待执行任务')
  fs.rmSync(QUOTA_FILE, { force: true })
})

test('E117 未完成任务 409、不存在 404、目录穿越 404', async () => {
  const pending = await prisma.dataTask.create({
    data: { userId: tokens.adminId, type: 'BACKUP_JSON', status: 'PENDING', precheckMeta: JSON.stringify({ scope: 'entries' }) },
  })
  owned.taskIds.push(pending.id)
  await expectCode('GET', `/api/admin/backups/${pending.id}/download`, 'COMMON_CONFLICT', { token: tokens.admin }, '未完成')
  await expectCode('GET', '/api/admin/backups/cuid-not-here/download', 'COMMON_NOT_FOUND', { token: tokens.admin })
  await expectCode('GET', `/api/admin/backups/${encodeURIComponent('../quota-filler.json')}/download`, 'COMMON_NOT_FOUND', { token: tokens.admin }, '穿越')
})

test('E118 删除备份同时清记录与文件，重复删除 404', async () => {
  const created = await api('POST', '/api/admin/backups', { token: tokens.admin, body: { scope: 'entries' } })
  owned.taskIds.push(created.body.id)
  const done = await waitBackup(created.body.id)
  const filePath = path.join(BACKUP_DIR, `${created.body.id}.json`)
  assert.ok(fs.existsSync(filePath))

  const del = await api('DELETE', `/api/admin/backups/${created.body.id}`, { token: tokens.admin })
  assert.equal(del.status, 204)
  assert.ok(!fs.existsSync(filePath), '文件应随记录一起删除')
  assert.equal(await prisma.dataTask.count({ where: { id: created.body.id } }), 0)
  await expectCode('DELETE', `/api/admin/backups/${created.body.id}`, 'COMMON_NOT_FOUND', { token: tokens.admin }, '重复删除')
  assert.ok(done.sizeBytes > 0)
})

test('E119 缓存观测：命中计数、feature 过滤、分页与非法枚举', async () => {
  const sha = (s) => s.repeat(64).slice(0, 64)
  await ai.analyze({ userId: tokens.studentId, image: { sha256: sha('a') }, feature: 'GENERAL' })
  await ai.analyze({ userId: tokens.studentId, image: { sha256: sha('a') }, feature: 'GENERAL' })
  await ai.analyze({ userId: tokens.studentId, image: { sha256: sha('b') }, feature: 'SHEET' })

  const res = await api('GET', '/api/admin/ai-cache', { token: tokens.admin })
  assert.equal(res.status, 200)
  assert.equal(res.body.items.length, 2, '两个不同 sha256 各占一条缓存')
  for (const item of res.body.items) {
    assert.match(item.cacheKey, /^[0-9a-f]{64}:(GENERAL|SHEET|OCR|PRACTICE)$/)
    assert.ok(item.bytes > 0)
    assert.ok(item.createdAt && item.lastHitAt)
  }
  const hit = res.body.items.find((c) => c.cacheKey.startsWith(sha('a')))
  assert.equal(hit.hits, 1, '第二次 analyze 记一次命中')
  const miss = res.body.items.find((c) => c.cacheKey.startsWith(sha('b')))
  assert.equal(miss.hits, 0)
  assert.equal(res.body.stats.entries, 2)
  assert.ok(res.body.stats.hitRate > 0, '至少一次缓存命中')

  const filtered = await api('GET', '/api/admin/ai-cache?feature=SHEET', { token: tokens.admin })
  assert.ok(filtered.body.items.length >= 1 && filtered.body.items.every((c) => c.feature === 'SHEET'))
  assert.equal(filtered.body.stats.entries, res.body.stats.entries, 'stats 走全量口径，不随筛选变化')

  const paged = await api('GET', '/api/admin/ai-cache?page=1&pageSize=1', { token: tokens.admin })
  assert.equal(paged.body.items.length, 1)
  assert.equal(paged.body.pageSize, 1)

  await expectCode('GET', '/api/admin/ai-cache?feature=NOPE', 'COMMON_VALIDATION', { token: tokens.admin })
  await expectCode('GET', '/api/admin/ai-cache?pageSize=200', 'COMMON_VALIDATION', { token: tokens.admin })
})

test('E120 缓存清理：olderThanDays 边界与按 feature 清理', async () => {
  await ai.analyze({ userId: tokens.studentId, image: { sha256: 'c'.repeat(64) }, feature: 'PRACTICE' })
  const only = await api('POST', '/api/admin/cache/clear', { token: tokens.admin, body: { olderThanDays: 0, feature: 'PRACTICE' } })
  assert.equal(only.status, 200)
  assert.ok(only.body.removed >= 1)
  assert.ok(only.body.freedBytes > 0)
  const afterFeature = await api('GET', '/api/admin/ai-cache?feature=PRACTICE', { token: tokens.admin })
  assert.equal(afterFeature.body.items.length, 0)

  const future = await api('POST', '/api/admin/cache/clear', { token: tokens.admin, body: { olderThanDays: 365 } })
  assert.equal(future.body.removed, 0, '365 天内的缓存不该被清掉')

  await expectCode('POST', '/api/admin/cache/clear', 'COMMON_VALIDATION', { token: tokens.admin, body: { olderThanDays: 'abc' } })
  await expectCode('POST', '/api/admin/cache/clear', 'COMMON_VALIDATION', { token: tokens.admin, body: { olderThanDays: -1 } })
  await expectCode('POST', '/api/admin/cache/clear', 'COMMON_VALIDATION', { token: tokens.admin, body: { feature: 'NOPE' } })

  const all = await api('POST', '/api/admin/cache/clear', { token: tokens.admin, body: { olderThanDays: 0 } })
  assert.ok(all.body.removed >= 1)
  const empty = await api('GET', '/api/admin/ai-cache', { token: tokens.admin })
  assert.equal(empty.body.stats.entries, 0)
})

test('E121 日志清理：只删合成行，参数校验齐全', async () => {
  // 真实审计流水不可能早于 2020，先清掉往次中断留下的合成行，用例可重复跑
  await prisma.auditLog.deleteMany({ where: { createdAt: { lt: PAST_BOUND } } })
  for (const level of ['INFO', 'WARN', 'ERROR']) {
    const row = await prisma.auditLog.create({
      data: { userId: tokens.adminId, action: 'ADMIN_LOG_CLEAN', targetType: 'log', level, message: `M6 合成日志 ${level}`, createdAt: PAST },
    })
    owned.auditIds.push(row.id)
  }
  assert.equal(await prisma.auditLog.count({ where: { createdAt: { lt: PAST_BOUND } } }), 3)

  const res = await api('DELETE', `/api/admin/logs?before=${PAST_BOUND.toISOString()}`, { token: tokens.admin })
  assert.equal(res.status, 200)
  assert.equal(res.body.removed, 3)
  assert.equal(await prisma.auditLog.count({ where: { createdAt: { lt: PAST_BOUND } } }), 0, '只应命中合成行')

  await expectCode('DELETE', '/api/admin/logs?before=not-a-date', 'COMMON_VALIDATION', { token: tokens.admin })
  await expectCode('DELETE', '/api/admin/logs?level=DEBUG', 'COMMON_VALIDATION', { token: tokens.admin })
  await expectCode('DELETE', '/api/admin/logs', 'COMMON_VALIDATION', { token: tokens.admin }, '无条件清空需拒绝')
})

test('E122 单条练习记录删除：本人 204，他人 404', async () => {
  const mine = await prisma.practiceRecord.create({
    data: { userId: tokens.studentId, difficulty: 'EASY', stem: 'M6 单条删除用例', referenceAnswer: '略' },
  })
  const theirs = await prisma.practiceRecord.create({
    data: { userId: tokens.studentId, difficulty: 'EASY', stem: 'M6 归属校验用例', referenceAnswer: '略' },
  })
  owned.practiceIds.push(mine.id, theirs.id)

  const del = await api('DELETE', `/api/practice/records/${mine.id}`, { token: tokens.student })
  assert.equal(del.status, 204)
  assert.equal(await prisma.practiceRecord.count({ where: { id: mine.id } }), 0)

  await expectCode('DELETE', `/api/practice/records/${theirs.id}`, 'COMMON_NOT_FOUND', { token: tokens.other }, 'ACC-07 统一 404')
  await expectCode('DELETE', `/api/practice/records/${mine.id}`, 'COMMON_NOT_FOUND', { token: tokens.student }, '重复删除')
  await expectCode('DELETE', '/api/practice/records/random-id', 'COMMON_UNAUTHORIZED', {}, '无令牌')
})
