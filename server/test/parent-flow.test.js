// 家长协同只读全链路集成测试（M5 验收：取码→申请→确认→三视图只读→解绑→越权）
// 沿用 M4 的做法：require app 起临时端口 + Node 内置 fetch，令牌由 jwt.sign 现场签发（避开 E02 登录限流）
process.env.NODE_ENV = 'test'
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const jwt = require('jsonwebtoken')
const prisma = require('../src/prisma')
const config = require('../src/config')
const app = require('../src/index')
const { ERROR_CODES } = require('../src/utils/response')

let server
let base
const tokens = {}
// 本次测试新建的行（Q4a：种子数据一律不动，收尾按 id 精确回收）
const owned = { bindingIds: [] }

async function signIn(email) {
  const user = await prisma.user.findUnique({ where: { email } })
  assert.ok(user, `种子账号缺失：${email}`)
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    token: jwt.sign({ sub: user.id, role: user.role, name: user.name }, config.JWT_SECRET, { expiresIn: '1h' }),
  }
}

async function api(method, path, { token, body } = {}) {
  const h = {}
  if (token) h.Authorization = `Bearer ${token}`
  if (body !== undefined) h['Content-Type'] = 'application/json'
  const res = await fetch(`${base}${path}`, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined })
  const text = await res.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed }
}

async function expectCode(method, path, code, opts, note = '') {
  const res = await api(method, path, opts)
  assert.equal(res.body && res.body.code, code, `${method} ${path} ${note}：期望 ${code}，实得 ${res.status} ${JSON.stringify(res.body)}`)
  assert.equal(res.status, ERROR_CODES[code], `${method} ${path} HTTP 状态需取自 §2.4 注册表`)
  return res
}

/** 找一个库内未占用的 6 位码，用于断言 PAR_CODE_INVALID（避免随机撞码导致偶发失败） */
async function freeCode() {
  const taken = new Set((await prisma.user.findMany({ where: { parentCode: { not: null } }, select: { parentCode: true } })).map((u) => u.parentCode))
  for (let i = 1; i <= 1000000; i++) {
    const code = String(i).padStart(6, '0')
    if (!taken.has(code)) return code
  }
  assert.fail('无法构造未占用的家长码')
}

// 本次新建的绑定（[0]=parent↔wu，[1]=aunt↔wu）
const made = {}
// 用例开始前已存在家长码的账号，after() 只清本次惰性生成的
let codeOwnersBefore = null

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  base = `http://127.0.0.1:${server.address().port}`
  codeOwnersBefore = new Set((await prisma.user.findMany({ where: { parentCode: { not: null } }, select: { id: true } })).map((u) => u.id))
  const [parent, aunt, student, other, teacher] = await Promise.all([
    signIn('parent@example.com'), signIn('aunt@example.com'), signIn('student@example.com'),
    signIn('wu@example.com'), signIn('teacher@example.com'),
  ])
  Object.assign(tokens, {
    parent: parent.token, parentId: parent.id,
    aunt: aunt.token, auntId: aunt.id,
    student: student.token, studentId: student.id,
    other: other.token, otherId: other.id,
    teacher: teacher.token,
  })
})

after(async () => {
  if (owned.bindingIds.length) {
    await prisma.parentBinding.deleteMany({ where: { id: { in: owned.bindingIds } } })
  }
  // 惰性生成的家长码回退为用例前状态，不给他人留下外来码
  const nowOwners = await prisma.user.findMany({ where: { parentCode: { not: null } }, select: { id: true } })
  const generated = nowOwners.map((u) => u.id).filter((id) => !codeOwnersBefore.has(id))
  if (generated.length) {
    await prisma.user.updateMany({ where: { id: { in: generated } }, data: { parentCode: null } })
  }
  await prisma.$disconnect()
  server.close()
})

test('E105 无令牌 → 401，不泄露家长码', async () => {
  await expectCode('GET', '/api/me/parent-codes', 'COMMON_UNAUTHORIZED', {}, '未登录')
})

test('E105 学生取家长码：惰性生成 6 位数字且幂等', async () => {
  const first = await api('GET', '/api/me/parent-codes', { token: tokens.other })
  assert.equal(first.status, 200)
  assert.match(String(first.body.code), /^\d{6}$/, '家长码需为 6 位数字')
  assert.deepEqual(first.body.bindings, [], 'wu 无种子绑定')
  made.code = first.body.code

  const second = await api('GET', '/api/me/parent-codes', { token: tokens.other })
  assert.equal(second.body.code, first.body.code, '重复读取必须回到同一个码（惰性生成只发生一次）')
  const row = await prisma.user.findUnique({ where: { id: tokens.otherId }, select: { parentCode: true } })
  assert.equal(row.parentCode, first.body.code, '码需真实落库，不能只在响应里')

  // 有绑定的学生：bindings 带回种子记录
  const mine = await api('GET', '/api/me/parent-codes', { token: tokens.student })
  assert.equal(mine.status, 200)
  assert.ok(mine.body.bindings.length >= 2, '种子应有 2 条绑定')
  assert.ok(mine.body.bindings.some((b) => b.status === 'CONFIRMED'))
  assert.ok(mine.body.bindings.some((b) => b.status === 'PENDING'))
  made.studentCode = mine.body.code
})

test('E106 绑定入口：身份 403 / 码无效 404 / 重复绑定 409', async () => {
  const unused = await freeCode()
  await expectCode('POST', '/api/parent/bind', 'COMMON_FORBIDDEN', { token: tokens.student, body: { code: made.code } }, '学生身份')
  await expectCode('POST', '/api/parent/bind', 'COMMON_FORBIDDEN', { token: tokens.teacher, body: { code: made.code } }, '教师身份')
  await expectCode('POST', '/api/parent/bind', 'PAR_CODE_INVALID', { token: tokens.parent, body: { code: '00ab11' } }, '格式非法')
  await expectCode('POST', '/api/parent/bind', 'PAR_CODE_INVALID', { token: tokens.parent, body: { code: unused } }, '码不存在')
  await expectCode('POST', '/api/parent/bind', 'PAR_CODE_INVALID', { token: tokens.parent, body: {} }, '缺少 code')

  // 种子的 CONFIRMED 绑定重复申请 → PAR_ALREADY_BOUND
  await expectCode('POST', '/api/parent/bind', 'PAR_ALREADY_BOUND', { token: tokens.parent, body: { code: made.studentCode } }, '种子已绑定')
})

test('E106→E107→E108：申请进 PENDING → 重复申请 409 → 学生确认 / 拒绝', async () => {
  const bind = await api('POST', '/api/parent/bind', { token: tokens.parent, body: { code: made.code } })
  assert.equal(bind.status, 201, JSON.stringify(bind.body))
  assert.equal(bind.body.status, 'PENDING')
  assert.equal(bind.body.student.id, tokens.otherId)
  assert.equal(bind.body.student.name, (await prisma.user.findUnique({ where: { id: tokens.otherId } })).name)
  assert.ok(bind.body.requestedAt)
  owned.bindingIds.push(bind.body.id)
  made.parentBinding = bind.body.id

  await expectCode('POST', '/api/parent/bind', 'PAR_PENDING', { token: tokens.parent, body: { code: made.code } }, '同家长重复申请')

  // 另一家长（林小姨）申请同一学生：不同家长，允许进入 PENDING
  const second = await api('POST', '/api/parent/bind', { token: tokens.aunt, body: { code: made.code } })
  assert.equal(second.status, 201, JSON.stringify(second.body))
  owned.bindingIds.push(second.body.id)
  made.auntBinding = second.body.id

  const list = await api('GET', '/api/me/parent-requests?status=PENDING', { token: tokens.other })
  assert.equal(list.status, 200)
  assert.equal(list.body.items.length, 2)
  assert.ok(list.body.items.map((i) => i.id).includes(bind.body.id))
  assert.equal(list.body.total, 2)
  assert.equal(list.body.page, 1)
  await expectCode('GET', '/api/me/parent-requests?status=NOPE', 'COMMON_VALIDATION', { token: tokens.other }, '非法状态筛选')
  await expectCode('GET', '/api/me/parent-requests?pageSize=101', 'COMMON_VALIDATION', { token: tokens.other }, 'pageSize 上限')

  // 越权：别的家长不能决策他人申请；学生本人可以
  await expectCode('POST', `/api/me/parent-requests/${bind.body.id}/decision`, 'COMMON_NOT_FOUND', { token: tokens.student, body: { decision: 'CONFIRM' } }, '非本人申请')
  await expectCode('POST', `/api/me/parent-requests/${bind.body.id}/decision`, 'COMMON_VALIDATION', { token: tokens.other, body: { decision: 'MAYBE' } }, '非法决策')

  const confirmed = await api('POST', `/api/me/parent-requests/${bind.body.id}/decision`, { token: tokens.other, body: { decision: 'CONFIRM' } })
  assert.equal(confirmed.status, 200)
  assert.equal(confirmed.body.status, 'CONFIRMED')
  assert.ok(confirmed.body.confirmedAt)
  await expectCode('POST', `/api/me/parent-requests/${bind.body.id}/decision`, 'COMMON_CONFLICT', { token: tokens.other, body: { decision: 'REJECT' } }, '已处理不可再决策')

  const rejected = await api('POST', `/api/me/parent-requests/${second.body.id}/decision`, { token: tokens.other, body: { decision: 'REJECT' } })
  assert.equal(rejected.body.status, 'REJECTED')
  assert.equal(rejected.body.confirmedAt, null)

  // REJECTED 后重新申请：复活为 PENDING 且不新增行（同一亲子仅一条非 REVOKED）
  const again = await api('POST', '/api/parent/bind', { token: tokens.aunt, body: { code: made.code } })
  assert.equal(again.status, 201)
  assert.equal(again.body.id, second.body.id, '应复用原行而非新增')
  assert.equal(again.body.status, 'PENDING')
  const pairCount = await prisma.parentBinding.count({ where: { parentId: tokens.auntId, studentId: tokens.otherId } })
  assert.equal(pairCount, 1, '同一 (parent, student) 不应出现多行')
})

test('E110 孩子列表：只含 CONFIRMED，overview 四件套与库内一致', async () => {
  const res = await api('GET', '/api/parent/children', { token: tokens.parent })
  assert.equal(res.status, 200)
  const ids = res.body.items.map((i) => i.userId)
  assert.ok(ids.includes(tokens.studentId), '种子 CONFIRMED 孩子应在列表内')
  assert.ok(ids.includes(tokens.otherId), '本次确认的孩子应出现')
  const card = res.body.items.find((i) => i.userId === tokens.studentId)
  for (const key of ['userId', 'name', 'className', 'grade', 'bindingId', 'boundAt', 'overview']) {
    assert.ok(key in card, `缺字段 ${key}`)
  }
  for (const key of ['totalEntries', 'masteredRate', 'pendingAssignments', 'overdueReviews']) {
    assert.ok(key in card.overview, `overview 缺字段 ${key}`)
  }
  assert.equal(card.overview.totalEntries, await prisma.wrongEntry.count({ where: { userId: tokens.studentId } }))

  // REJECTED 的家长看不到该孩子
  const auntRes = await api('GET', '/api/parent/children', { token: tokens.aunt })
  if (auntRes.status === 200) {
    assert.ok(!auntRes.body.items.map((i) => i.userId).includes(tokens.otherId), 'REJECTED 绑定不可进列表')
  } else {
    assert.equal(auntRes.body.code, 'PAR_NOT_BOUND', '无 CONFIRMED 绑定的家长 → 403')
  }

  await expectCode('GET', '/api/parent/children', 'COMMON_FORBIDDEN', { token: tokens.teacher }, '教师非家长')
})

test('E111 学习统计（清单 104）：脱敏快照不含 classRanking', async () => {
  const res = await api('GET', `/api/parent/children/${tokens.studentId}/overview`, { token: tokens.parent })
  assert.equal(res.status, 200)
  for (const key of ['student', 'totalEntries', 'masteredCount', 'masteredRate', 'subjectDist', 'accuracy', 'dueReviews', 'overdueReviews', 'weakTopics', 'trend14', 'assignments']) {
    assert.ok(key in res.body, `缺字段 ${key}`)
  }
  assert.equal('classRanking' in res.body, false, '家长侧必须剔除班级排名（他人数据）')
  assert.equal(res.body.trend14.length, 14)
  assert.equal(res.body.student.id, tokens.studentId)

  await expectCode('GET', `/api/parent/children/${tokens.studentId}/overview`, 'COMMON_UNAUTHORIZED', {}, '未登录')
  await expectCode('GET', `/api/parent/children/${tokens.otherId}/overview`, 'PAR_NOT_BOUND', { token: tokens.teacher }, '无绑定关系')
  await expectCode('GET', '/api/parent/children/does-not-exist/overview', 'PAR_NOT_BOUND', { token: tokens.parent }, '伪 id 不泄露存在性')
})

test('E112 复习进度（清单 105）：月历结构 + 参数校验', async () => {
  const res = await api('GET', `/api/parent/children/${tokens.studentId}/review-progress`, { token: tokens.parent })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const now = new Date()
  assert.equal(res.body.year, now.getFullYear())
  assert.equal(res.body.month, now.getMonth() + 1)
  const days = new Date(res.body.year, res.body.month, 0).getDate()
  assert.equal(res.body.daysInMonth, days)
  assert.equal(res.body.cells.length, days)
  assert.ok(res.body.firstWeekday >= 0 && res.body.firstWeekday <= 6, 'firstWeekday 需落在 0–6（0=周一）')
  const c1 = res.body.cells[0]
  for (const key of ['date', 'day', 'due', 'done', 'isToday', 'isPast']) assert.ok(key in c1, `cell 缺字段 ${key}`)
  assert.match(c1.date, /^\d{4}-\d{2}-01$/)
  assert.equal(c1.day, 1)
  for (const key of ['dueToday', 'overdue', 'weekDone', 'weekDue', 'weekRate', 'upcomingCount', 'upcomingDays', 'weakTopics']) {
    assert.ok(key in res.body, `缺字段 ${key}`)
  }
  assert.equal(res.body.cells.filter((x) => x.isToday).length, 1, '当月只应有一个今日')
  assert.ok(res.body.weekRate >= 0 && res.body.weekRate <= 100)

  // 跨月：历史月不应出现今日标记
  const prev = new Date(res.body.year, res.body.month - 2, 1)
  const other = await api('GET', `/api/parent/children/${tokens.studentId}/review-progress?year=${prev.getFullYear()}&month=${prev.getMonth() + 1}`, { token: tokens.parent })
  assert.equal(other.status, 200)
  assert.equal(other.body.cells.some((x) => x.isToday), false)
  assert.equal(other.body.daysInMonth, new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate())

  await expectCode('GET', `/api/parent/children/${tokens.studentId}/review-progress?month=13`, 'COMMON_VALIDATION', { token: tokens.parent }, 'month 越界')
  await expectCode('GET', `/api/parent/children/${tokens.studentId}/review-progress?year=1900`, 'COMMON_VALIDATION', { token: tokens.parent }, 'year 越界')
})

test('E113 作业情况（清单 106）：列表 + 提交摘要 + 汇总 + 筛选', async () => {
  const total = await prisma.assignment.count({
    where: { status: { not: 'DRAFT' }, classes: { some: { klass: { members: { some: { userId: tokens.studentId } } } } } },
  })
  const res = await api('GET', `/api/parent/children/${tokens.studentId}/homework`, { token: tokens.parent })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.total, total, '家长看到的作业数应等于孩子可见作业数')
  assert.equal(res.body.items.length, total)
  for (const key of ['id', 'title', 'subject', 'teacher', 'deadline', 'deadlineTime', 'status', 'late', 'missing', 'submission']) {
    assert.ok(key in res.body.items[0], `缺字段 ${key}`)
  }
  const withSub = res.body.items.find((i) => i.submission)
  assert.ok(withSub, '种子应含已提交作业')
  for (const key of ['id', 'status', 'score', 'comment', 'text', 'submittedAt', 'images']) {
    assert.ok(key in withSub.submission, `submission 缺字段 ${key}`)
  }
  assert.ok(withSub.submission.images.every((img) => img.url.startsWith('/api/assignments/')), '图片只回 E100 鉴权 URL')
  for (const key of ['total', 'submitted', 'graded', 'late', 'avgScore']) assert.ok(key in res.body.summary, `summary 缺字段 ${key}`)
  assert.equal(res.body.summary.total, total)
  assert.ok(Array.isArray(res.body.subjects))

  const graded = await api('GET', `/api/parent/children/${tokens.studentId}/homework?status=GRADED`, { token: tokens.parent })
  assert.ok(graded.body.items.every((i) => i.status === 'GRADED'))
  assert.equal(graded.body.summary.total, total, '汇总按全量口径，不随筛选变化')
  const paged = await api('GET', `/api/parent/children/${tokens.studentId}/homework?page=1&pageSize=1`, { token: tokens.parent })
  assert.equal(paged.body.items.length, Math.min(1, total))
  await expectCode('GET', `/api/parent/children/${tokens.studentId}/homework?status=WHATEVER`, 'COMMON_VALIDATION', { token: tokens.parent }, '非法状态')
  await expectCode('GET', `/api/parent/children/${tokens.studentId}/homework?subject=MUSIC`, 'COMMON_VALIDATION', { token: tokens.parent }, '非法学科')

  // 本用例开头家长已确认与 wu 的绑定，故 wu 的作业同样可读（E108 生效即打通读侧）
  const second = await api('GET', `/api/parent/children/${tokens.otherId}/homework`, { token: tokens.parent })
  assert.equal(second.status, 200)
  // 无任何绑定的账号读不到：教师身份也不是家长
  await expectCode('GET', `/api/parent/children/${tokens.otherId}/homework`, 'PAR_NOT_BOUND', { token: tokens.teacher }, '未绑定孩子的作业')
})

test('E114 家长首页聚合：counters 与明细一致，且与 E110 同口径', async () => {
  const res = await api('GET', '/api/parent/overview', { token: tokens.parent })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.children.length, res.body.counters.childCount)
  assert.equal(res.body.counters.pendingAssignments, res.body.children.reduce((s, r) => s + r.pendingAssignments, 0))
  assert.equal(res.body.counters.overdueReviews, res.body.children.reduce((s, r) => s + r.overdueReviews, 0))
  const brief = res.body.children.find((r) => r.userId === tokens.studentId)
  assert.ok(brief && typeof brief.name === 'string')
  for (const key of ['userId', 'name', 'className', 'masteredRate', 'pendingAssignments', 'overdueReviews', 'lastActivityAt']) {
    assert.ok(key in brief, `缺字段 ${key}`)
  }

  const list = await api('GET', '/api/parent/children', { token: tokens.parent })
  const card = list.body.items.find((i) => i.userId === tokens.studentId)
  assert.equal(brief.masteredRate, card.overview.masteredRate)
  assert.equal(brief.pendingAssignments, card.overview.pendingAssignments)
  assert.equal(brief.overdueReviews, card.overview.overdueReviews)

  await expectCode('GET', '/api/parent/overview', 'COMMON_FORBIDDEN', { token: tokens.student }, '学生非家长')
})

test('E109 解除绑定：置 REVOKED 保留记录，解绑后读孩子 403，可重新申请', async () => {
  // 上一用例把林小姨的申请复活成了 PENDING，先由学生确认才有绑定可解
  const confirmed = await api('POST', `/api/me/parent-requests/${made.auntBinding}/decision`, { token: tokens.other, body: { decision: 'CONFIRM' } })
  assert.equal(confirmed.body.status, 'CONFIRMED')
  assert.equal((await api('GET', `/api/parent/children/${tokens.otherId}/overview`, { token: tokens.aunt })).status, 200)

  await expectCode('DELETE', `/api/parent/bindings/${made.auntBinding}`, 'COMMON_FORBIDDEN', { token: tokens.student }, '非绑定双方')
  await expectCode('DELETE', '/api/parent/bindings/does-not-exist', 'COMMON_NOT_FOUND', { token: tokens.parent }, '不存在的绑定')

  const del = await api('DELETE', `/api/parent/bindings/${made.auntBinding}`, { token: tokens.aunt })
  assert.equal(del.status, 204)
  assert.equal(del.body, null, '204 不得带 body')
  await expectCode('GET', `/api/parent/children/${tokens.otherId}/overview`, 'PAR_NOT_BOUND', { token: tokens.aunt }, '解绑后不可读')

  const row = await prisma.parentBinding.findUnique({ where: { id: made.auntBinding } })
  assert.equal(row.status, 'REVOKED', '记录需保留供审计')
  assert.ok(row.revokedAt)

  // REVOKED 不挡新申请：新增一行 PENDING，历史行仍在
  const reborn = await api('POST', '/api/parent/bind', { token: tokens.aunt, body: { code: made.code } })
  assert.equal(reborn.status, 201, JSON.stringify(reborn.body))
  assert.equal(reborn.body.status, 'PENDING')
  assert.notEqual(reborn.body.id, made.auntBinding, '解绑历史需保留，重新申请另起一行')
  owned.bindingIds.push(reborn.body.id)

  // 学生侧同样可解除，且重复解除保持 204（幂等）
  assert.equal((await api('DELETE', `/api/parent/bindings/${reborn.body.id}`, { token: tokens.other })).status, 204)
  assert.equal((await api('DELETE', `/api/parent/bindings/${reborn.body.id}`, { token: tokens.other })).status, 204)
})
