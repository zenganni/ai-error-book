// 协同域全链路集成测试（M4 验收：建班→加入→布置→提交→批改→统计→概览）
// 不装 supertest：直接 require app 起临时端口，用 Node 24 内置 fetch/FormData/Blob。
// 会话令牌由 jwt.sign 现场签发，避开 E02 登录限流（5 次/15 分钟）对多次登录的干扰。
process.env.NODE_ENV = 'test'
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const jwt = require('jsonwebtoken')
const prisma = require('../src/prisma')
const config = require('../src/config')
const app = require('../src/index')
const { ERROR_CODES } = require('../src/utils/response')

// 1x1 PNG
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

let server
let base
const tokens = {}
const owned = { classIds: [], assignmentIds: [], submissionIds: [], entryIds: [], notebookIds: [] }

async function signIn(email) {
  const user = await prisma.user.findUnique({ where: { email } })
  assert.ok(user, `种子账号缺失：${email}`)
  return { id: user.id, token: jwt.sign({ sub: user.id, role: user.role, name: user.name }, config.JWT_SECRET, { expiresIn: '1h' }) }
}

async function api(method, path, { token, body, form, headers = {} } = {}) {
  const h = { ...headers }
  if (token) h.Authorization = `Bearer ${token}`
  if (body !== undefined) h['Content-Type'] = 'application/json'
  const res = await fetch(`${base}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : form,
  })
  const text = await res.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed, headers: res.headers }
}

async function expectCode(method, path, code, opts, note = '') {
  const res = await api(method, path, opts)
  assert.equal(res.body && res.body.code, code, `${method} ${path} ${note}：期望 ${code}，实得 ${res.status} ${JSON.stringify(res.body)}`)
  assert.equal(res.status, ERROR_CODES[code], `${method} ${path} HTTP 状态需取自 §2.4 注册表`)
  return res
}

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  base = `http://127.0.0.1:${server.address().port}`
  const [teacher, student, other] = await Promise.all([
    signIn('teacher@example.com'), signIn('student@example.com'), signIn('wu@example.com'),
  ])
  tokens.teacher = teacher.token
  tokens.teacherId = teacher.id
  tokens.student = student.token
  tokens.studentId = student.id
  tokens.other = other.token
  tokens.otherId = other.id
})

after(async () => {
  // 只清理本次测试新建的数据（Q4a：种子数据与其他人的数据一律不动）
  if (owned.entryIds.length) {
    await prisma.entryTag.deleteMany({ where: { entryId: { in: owned.entryIds } } })
    await prisma.entryImage.deleteMany({ where: { entryId: { in: owned.entryIds } } })
    await prisma.wrongEntry.deleteMany({ where: { id: { in: owned.entryIds } } })
    await prisma.tag.updateMany({ where: { id: { in: await taggedIds() } }, data: { entryCount: { decrement: 1 } } })
  }
  if (owned.notebookIds.length) {
    await prisma.notebook.update({ where: { id: owned.notebookIds[0] }, data: { entryCount: { decrement: owned.entryIds.length } } })
  }
  if (owned.submissionIds.length) {
    const imgs = await prisma.submissionImage.findMany({ where: { submissionId: { in: owned.submissionIds } }, select: { storageKey: true } })
    await prisma.submissionImage.deleteMany({ where: { submissionId: { in: owned.submissionIds } } })
    const fs = require('node:fs')
    imgs.forEach((i) => fs.rmSync(i.storageKey, { force: true }))
  }
  if (owned.assignmentIds.length) {
    await prisma.assignmentSubmission.deleteMany({ where: { assignmentId: { in: owned.assignmentIds } } })
    await prisma.assignment.deleteMany({ where: { id: { in: owned.assignmentIds } } })
  }
  if (owned.classIds.length) {
    await prisma.assignmentClass.deleteMany({ where: { classId: { in: owned.classIds } } })
    await prisma.classMember.deleteMany({ where: { classId: { in: owned.classIds } } })
    await prisma.class.deleteMany({ where: { id: { in: owned.classIds } } })
  }
  await prisma.$disconnect()
  server.close()
})

async function taggedIds() {
  return (await prisma.entryTag.findMany({ where: { entryId: { in: owned.entryIds } }, select: { tagId: true } })).map((r) => r.tagId)
}

test('E09 上传图片读取：属主 200、未登录 401、他人 404、旧静态目录已下线（TC-507 / LQR-10）', async () => {
  // 上传走 multipart，与 E99 用同一份 1x1 PNG
  const form = new FormData()
  form.set('file', new Blob([Buffer.from(PNG_BASE64, 'base64')], { type: 'image/png' }), 'e09.png')
  const up = await api('POST', '/api/uploads', { token: tokens.student, form })
  assert.equal(up.status, 201)
  assert.match(up.body.url, /^\/api\/uploads\//, '出参 url 必须指向鉴权路由')
  const imageId = up.body.imageId

  try {
    const name = up.body.url.split('/').pop()
    const mine = await api('GET', up.body.url, { token: tokens.student })
    assert.equal(mine.status, 200)
    assert.equal(mine.headers.get('content-type'), 'image/png')
    assert.equal(mine.headers.get('cache-control'), 'private, max-age=86400')

    // 未登录：鉴权路由 401；旧的公开静态挂载必须已经移除（404，而不是 200）
    assert.equal((await api('GET', up.body.url)).body.code, 'COMMON_UNAUTHORIZED')
    assert.equal((await api('GET', `/uploads/${name}`)).status, 404)

    // 他人拼 URL：与「文件不存在」同码，不泄露文件是否存在
    assert.equal((await api('GET', up.body.url, { token: tokens.other })).status, 404)
    assert.equal((await api('GET', '/api/uploads/not-a-real-file.png', { token: tokens.student })).status, 404)
    // 目录穿越尝试同样 404
    assert.equal((await api('GET', '/api/uploads/..%2F..%2Fpackage.json', { token: tokens.student })).status, 404)
  } finally {
    const row = await prisma.entryImage.findUnique({ where: { id: imageId }, select: { imagePath: true } })
    await prisma.entryImage.deleteMany({ where: { id: imageId } })
    if (row?.imagePath) fs.rmSync(row.imagePath, { force: true })
  }
})

test('未认证请求一律 401（协同路由挂载点不再压 withAuth）', async () => {
  for (const path of ['/api/classes', '/api/classes/1/members', '/api/assignments', '/api/assignments/1/stats', '/api/me/assignments']) {
    const res = await api('GET', path)
    assert.equal(res.body.code, 'COMMON_UNAUTHORIZED', path)
  }
  const post = await api('POST', '/api/classes/join', { body: { code: '123456' } })
  assert.equal(post.body.code, 'COMMON_UNAUTHORIZED')
})

test('E81 建班：学生 403 / 教师 201 / 同名 409 / 空名 422', async () => {
  await expectCode('POST', '/api/classes', 'COMMON_FORBIDDEN', { token: tokens.student, body: { name: '越权班' } }, '（清单 76 入口只开给教师）')

  const name = `集成测试班 ${Date.now()}`
  const res = await api('POST', '/api/classes', { token: tokens.teacher, body: { name, subject: 'MATH', grade: '高一', stage: 'SENIOR' } })
  assert.equal(res.status, 201)
  assert.match(res.body.code, /^\d{6}$/, '加入码需服务端生成，6 位')
  assert.equal(res.body.status, 'ACTIVE')
  assert.equal(res.body.studentCount, 0)
  assert.equal(res.body.teacher.id, tokens.teacherId)
  owned.classIds.push(res.body.id)

  const dup = await api('POST', '/api/classes', { token: tokens.teacher, body: { name } })
  assert.equal(dup.body.code, 'COMMON_CONFLICT')
  await expectCode('POST', '/api/classes', 'COMMON_VALIDATION', { token: tokens.teacher, body: { name: '  ' } })
  await expectCode('POST', '/api/classes', 'COMMON_VALIDATION', { token: tokens.teacher, body: { name: '学科非法', subject: 'SPORTS' } })
})

test('E85 凭码入班：无效 404 / 成功 200 / 重复 409', async () => {
  const klass = await prisma.class.findUnique({ where: { id: owned.classIds[0] } })
  await expectCode('POST', '/api/classes/join', 'CLS_CODE_INVALID', { token: tokens.student, body: { code: '000000' } })

  const res = await api('POST', '/api/classes/join', { token: tokens.student, body: { code: klass.code } })
  assert.equal(res.status, 200)
  assert.equal(res.body.classId, klass.id)
  assert.equal(res.body.role, 'STUDENT')
  assert.ok(res.body.joinedAt)

  await expectCode('POST', '/api/classes/join', 'CLS_ALREADY_MEMBER', { token: tokens.student, body: { code: klass.code } })
})

test('E82/E83/E86 班级列表按 scope 收敛，成员名单越权 403', async () => {
  const classId = owned.classIds[0]
  const teaching = await api('GET', '/api/classes?scope=teaching', { token: tokens.teacher })
  assert.ok(teaching.body.items.some((x) => x.id === classId))
  const joined = await api('GET', '/api/classes?scope=joined', { token: tokens.student })
  assert.ok(joined.body.items.some((x) => x.id === classId))
  await expectCode('GET', '/api/classes?scope=all', 'COMMON_VALIDATION', { token: tokens.student })
  await expectCode('GET', '/api/classes?pageSize=200', 'COMMON_VALIDATION', { token: tokens.teacher }, '（分页上限 100）')

  const detail = await api('GET', `/api/classes/${classId}`, { token: tokens.student })
  assert.equal(detail.body.myRole, 'STUDENT')
  assert.equal(detail.body.studentCount, 1)

  const members = await api('GET', `/api/classes/${classId}/members`, { token: tokens.teacher })
  assert.equal(members.body.total, 2)
  const row = members.body.items.find((m) => m.role === 'STUDENT')
  assert.equal(typeof row.entryCount, 'number')
  assert.equal(typeof row.submissionRate, 'number')

  await expectCode('GET', `/api/classes/${classId}/members`, 'ASG_NOT_MEMBER', { token: tokens.other }, '（非本班）')
  await expectCode('GET', '/api/classes/not-exist', 'COMMON_NOT_FOUND', { token: tokens.other }, '（ACC-07 不区分不存在/无权）')
})

test('E92 布置作业：非教师 403 / 空班级 422 / 非法学科 422 / 成功 201', async () => {
  const classId = owned.classIds[0]
  await expectCode('POST', '/api/assignments', 'CLS_NOT_TEACHER', {
    token: tokens.student, body: { title: '越权作业', subject: 'MATH', classIds: [classId], deadline: '2026-12-31' },
  })
  await expectCode('POST', '/api/assignments', 'COMMON_VALIDATION', {
    token: tokens.teacher, body: { title: '缺班级', subject: 'MATH', classIds: [], deadline: '2026-12-31' },
  })
  await expectCode('POST', '/api/assignments', 'COMMON_VALIDATION', {
    token: tokens.teacher, body: { title: '学科非法', subject: 'SPORTS', classIds: [classId], deadline: '2026-12-31' },
  })

  const res = await api('POST', '/api/assignments', {
    token: tokens.teacher,
    body: {
      title: `集成测试作业 ${Date.now()}`, subject: 'MATH', classIds: [classId],
      deadline: '2026-12-31', deadlineTime: '22:00', allowResubmit: true,
    },
  })
  assert.equal(res.status, 201)
  assert.equal(res.body.status, 'PUBLISHED')
  assert.equal(res.body.deadline, '2026-12-31')
  assert.equal(res.body.deadlineTime, '22:00')
  assert.equal(res.body.total, 1)
  assert.deepEqual(res.body.classIds, [classId])
  owned.assignmentIds.push(res.body.id)
})

test('E97 学生作业列表：派生状态 PENDING + 计数器自洽', async () => {
  const res = await api('GET', '/api/me/assignments', { token: tokens.student })
  assert.equal(res.status, 200)
  const item = res.body.items.find((x) => x.id === owned.assignmentIds[0])
  assert.equal(item.status, 'PENDING')
  assert.equal(item.editable, true)
  assert.equal(item.missing, false)
  assert.equal(item.submission, null)
  assert.ok(item.daysLeft > 0)
  const klass = await prisma.class.findUnique({ where: { id: owned.classIds[0] } })
  assert.equal(item.className, klass.name, '学生列表需带班级名')
  assert.equal(item.teacher, '陈老师', '学生列表需带教师名')
  const sum = ['pending', 'submitted', 'graded', 'late', 'missing'].reduce((s, k) => s + res.body.counters[k], 0)
  assert.equal(sum, res.body.counters.total)
  assert.equal(res.body.total, res.body.counters.total)
  await expectCode('GET', '/api/me/assignments?status=NOPE', 'COMMON_VALIDATION', { token: tokens.student })
})

test('E99 提交作业：幂等键必填、图片落盘、E98 可查', async () => {
  const aid = owned.assignmentIds[0]
  await expectCode('POST', `/api/assignments/${aid}/submissions`, 'COMMON_VALIDATION', {
    token: tokens.student, form: new FormData(), headers: { 'Idempotency-Key': `no-content-${Date.now()}` },
  }, '（正文与图片都为空）')

  const key = `it-${Date.now()}`
  const form = new FormData()
  form.set('text', '配方得顶点 (2,-1)，最小值 -1。')
  form.set('images', new Blob([Buffer.from(PNG_BASE64, 'base64')], { type: 'image/png' }), 'answer.png')
  const res = await api('POST', `/api/assignments/${aid}/submissions`, { token: tokens.student, form, headers: { 'Idempotency-Key': key } })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  assert.equal(res.body.status, 'SUBMITTED')
  assert.equal(res.body.late, false)
  assert.equal(res.body.images.length, 1)
  assert.ok(res.body.images[0].size > 0)
  assert.match(res.body.images[0].url, new RegExp(`^/api/assignments/${aid}/submissions/${tokens.studentId}/images/`))
  assert.equal(res.body.assignment.deadline, '2026-12-31')
  owned.submissionIds.push(res.body.id)
  const filesAfterFirst = fs.readdirSync(config.UPLOAD_DIR).length

  const replay = await api('POST', `/api/assignments/${aid}/submissions`, { token: tokens.student, form, headers: { 'Idempotency-Key': key } })
  assert.equal(replay.status, 201)
  assert.equal(replay.body.id, res.body.id, '同一 Idempotency-Key 必须回放同一次提交')
  assert.equal(fs.readdirSync(config.UPLOAD_DIR).length, filesAfterFirst, '回放请求不得留下孤儿文件')

  const bad = new FormData()
  bad.set('images', new Blob(['not an image'], { type: 'text/plain' }), 'a.txt')
  await expectCode('POST', `/api/assignments/${aid}/submissions`, 'SUB_INVALID_IMAGE', {
    token: tokens.student, form: bad, headers: { 'Idempotency-Key': `bad-${Date.now()}` },
  })
  assert.equal(fs.readdirSync(config.UPLOAD_DIR).length, filesAfterFirst, '格式拒绝不得留下孤儿文件')

  const list = await api('GET', `/api/assignments/${aid}/submissions`, { token: tokens.teacher })
  assert.equal(list.body.total, 1)
  assert.equal(list.body.items[0].studentName, '林同学')
  assert.equal(list.body.items[0].images.length, 1)
})

test('E100 提交图片鉴权读取：本班教师 200，非成员 404（作业域统一 404，TC-503）', async () => {
  const aid = owned.assignmentIds[0]
  const img = await prisma.submissionImage.findFirst({ where: { submissionId: owned.submissionIds[0] } })
  const url = `/api/assignments/${aid}/submissions/${tokens.studentId}/images/${img.id}/raw`

  const res = await api('GET', url, { token: tokens.teacher })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'private, max-age=86400')
  await expectCode('GET', url, 'COMMON_NOT_FOUND', { token: tokens.other })
})

test('E101 批改 → E102 结果页 → 已批改禁止重交', async () => {
  const aid = owned.assignmentIds[0]
  const questions = await prisma.assignmentQuestion.findMany({ where: { assignmentId: aid } })

  await expectCode('POST', `/api/assignments/${aid}/submissions/${tokens.studentId}/grade`, 'COMMON_VALIDATION', {
    token: tokens.teacher, body: { score: 120 },
  })
  const form = new FormData()
  form.set('text', '重交')
  await expectCode('POST', `/api/assignments/${aid}/submissions`, 'COMMON_NOT_FOUND', {
    token: tokens.other, form, headers: { 'Idempotency-Key': `other-${Date.now()}` },
  }, '（非本班不可提交，作业 id 不回 403 以免泄露存在性）')

  const res = await api('POST', `/api/assignments/${aid}/submissions/${tokens.studentId}/grade`, {
    token: tokens.teacher,
    body: {
      score: 95,
      comment: '步骤完整。',
      ...(questions.length ? { items: [{ questionId: questions[0].id, verdict: 'CORRECT', comment: '对' }] } : {}),
    },
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.status, 'GRADED')
  assert.equal(res.body.score, 95)
  assert.ok(res.body.gradedAt)

  const mine = await api('GET', `/api/assignments/${aid}/my-result`, { token: tokens.student })
  assert.equal(mine.body.submission.score, 95)
  assert.equal(mine.body.submission.comment, '步骤完整。')
  assert.equal(mine.body.assignment.deadlineTime, '22:00')
  if (questions.length) {
    assert.equal(mine.body.submission.items[0].text, questions[0].text, 'E102 结果页需带题干')
    assert.equal(mine.body.submission.items[0].orderNo, questions[0].orderNo)
  }

  const again = new FormData()
  again.set('text', '再交一次')
  await expectCode('POST', `/api/assignments/${aid}/submissions`, 'ASG_ALREADY_GRADED', {
    token: tokens.student, form: again, headers: { 'Idempotency-Key': `re-${Date.now()}` },
  })
})

test('E93/E103/E89/E88 教师统计、教学概览与学生下钻（清单 79）', async () => {
  const aid = owned.assignmentIds[0]
  const classId = owned.classIds[0]

  const list = await api('GET', `/api/assignments?classId=${classId}`, { token: tokens.teacher })
  const row = list.body.items.find((x) => x.id === aid)
  assert.equal(row.stats.submitted, 1)
  assert.equal(row.stats.graded, 1)
  assert.equal(row.stats.pending, 0)
  assert.equal(row.submitted, 1)
  assert.equal(row.classNames.length, 1)

  const stats = await api('GET', `/api/assignments/${aid}/stats`, { token: tokens.teacher })
  assert.equal(stats.body.total, 1)
  assert.equal(stats.body.rate, 100)
  assert.equal(stats.body.avgScore, 95)
  assert.equal(stats.body.scoreBands.find((b) => b.band === '80-100').count, 1)
  assert.equal(stats.body.students[0].submitted, true)
  assert.equal(stats.body.students[0].score, 95)
  await expectCode('GET', `/api/assignments/${aid}/stats`, 'COMMON_NOT_FOUND', { token: tokens.other })
  await expectCode('GET', '/api/assignments?classId=not-exist', 'CLS_NOT_TEACHER', { token: tokens.teacher }, '（非本班教师）')

  const overview = await api('GET', `/api/classes/${classId}/overview`, { token: tokens.teacher })
  assert.equal(overview.body.class.id, classId)
  assert.equal(overview.body.studentCount, 1)
  assert.equal(overview.body.pendingGrading, 0)
  assert.equal(overview.body.lateCount, 0)
  assert.equal(overview.body.submissionRate, 100)
  assert.equal(overview.body.assignments.some((a) => a.assignmentId === aid), true)
  assert.equal(overview.body.ranking[0].submissionRate, 100)
  assert.equal(typeof overview.body.masteredRate, 'number')
  await expectCode('GET', `/api/classes/${classId}/overview`, 'CLS_NOT_TEACHER', { token: tokens.student }, '（清单 79 仅教师）')

  const detail = await api('GET', `/api/classes/${classId}/students/${tokens.studentId}`, { token: tokens.teacher })
  assert.equal(detail.body.student.id, tokens.studentId)
  assert.equal(detail.body.classRanking, 1)
  assert.equal(detail.body.trend14.length, 14)
  assert.ok(detail.body.assignments.some((a) => a.assignmentId === aid && a.status === 'GRADED'))
  await expectCode('GET', `/api/classes/${classId}/students/${tokens.otherId}`, 'COMMON_NOT_FOUND', { token: tokens.teacher }, '（他班学生不可下钻）')
})

test('E103 统计补齐未提交学生姓名，且待批数包含迟交', async () => {
  const classId = owned.classIds[0]
  const aid = owned.assignmentIds[0]
  const klass = await prisma.class.findUnique({ where: { id: classId } })
  assert.ok(klass)

  // 第二名班级成员未提交：名单仍要给出姓名，未提交数要 +1
  const join = await api('POST', '/api/classes/join', { token: tokens.other, body: { code: klass.code } })
  assert.equal(join.status, 200)
  try {
    const stats = await api('GET', `/api/assignments/${aid}/stats`, { token: tokens.teacher })
    assert.equal(stats.body.total, 2)
    assert.equal(stats.body.submitted, 1)
    assert.equal(stats.body.unsubmitted, 1)
    const other = await prisma.user.findUnique({ where: { id: tokens.otherId } })
    const row = stats.body.students.find((s) => s.studentId === tokens.otherId)
    assert.ok(row, '未提交学生也必须出现在 detail.students')
    assert.equal(row.name, other.name, '未提交学生姓名应由班级成员表补齐')
    assert.equal(row.submitted, false)
  } finally {
    await api('DELETE', `/api/classes/${classId}/members/${tokens.otherId}`, { token: tokens.teacher })
  }

  // 迟交同样待批：新建一份已过截止的作业，学生提交后 pending 必须为 1
  const past = await api('POST', '/api/assignments', {
    token: tokens.teacher,
    body: {
      title: `迟交统计 ${Date.now()}`,
      subject: 'MATH',
      classIds: [classId],
      deadline: '2020-01-01',
    },
  })
  assert.equal(past.status, 201)
  owned.assignmentIds.push(past.body.id)

  const form = new FormData()
  form.set('text', '迟交作业正文')
  const submitted = await api('POST', `/api/assignments/${past.body.id}/submissions`, {
    token: tokens.student,
    form,
    headers: { 'Idempotency-Key': `late-${Date.now()}` },
  })
  assert.equal(submitted.status, 201)
  assert.equal(submitted.body.late, true)

  const lateStats = await api('GET', `/api/assignments/${past.body.id}/stats`, { token: tokens.teacher })
  assert.equal(lateStats.body.late, 1)
  assert.equal(lateStats.body.pending, 1, 'LATE 仍待教师批改，pending 不能漏算')
})

test('E95 改期需二次确认，E96/E91 有提交时拒删', async () => {
  const aid = owned.assignmentIds[0]
  const classId = owned.classIds[0]

  await expectCode('PATCH', `/api/assignments/${aid}`, 'COMMON_CONFLICT', { token: tokens.teacher, body: { deadline: '2026-12-30' } })
  const confirmed = await api('PATCH', `/api/assignments/${aid}`, { token: tokens.teacher, body: { deadline: '2026-12-30', confirm: true } })
  assert.equal(confirmed.status, 200)
  assert.equal(confirmed.body.deadline, '2026-12-30')

  await expectCode('DELETE', `/api/assignments/${aid}`, 'COMMON_CONFLICT', { token: tokens.teacher })
  await expectCode('DELETE', `/api/classes/${classId}`, 'COMMON_CONFLICT', { token: tokens.teacher })
})

test('E94 学生视角附 mySubmission 与派生视图，教师视角附 stats', async () => {
  const aid = owned.assignmentIds[0]
  const asStudent = await api('GET', `/api/assignments/${aid}`, { token: tokens.student })
  assert.equal(asStudent.body.mySubmission.status, 'GRADED')
  assert.equal(asStudent.body.view.status, 'GRADED')
  assert.equal(asStudent.body.view.editable, false)
  assert.equal(asStudent.body.stats, null)
  assert.ok(Array.isArray(asStudent.body.questions))

  const asTeacher = await api('GET', `/api/assignments/${aid}`, { token: tokens.teacher })
  assert.equal(asTeacher.body.mySubmission, null)
  assert.equal(asTeacher.body.stats.submitted, 1)
  await expectCode('GET', `/api/assignments/${aid}`, 'COMMON_NOT_FOUND', { token: tokens.other })
})

test('E90 重置加入码后旧码立即失效；E87 移出成员保留历史提交', async () => {
  const classId = owned.classIds[0]
  await expectCode('DELETE', `/api/classes/${classId}/members/${tokens.teacherId}`, 'COMMON_CONFLICT', { token: tokens.teacher }, '（教师本人不可移出）')

  const before = (await prisma.class.findUnique({ where: { id: classId } })).code
  const regen = await api('POST', `/api/classes/${classId}/code/regenerate`, { token: tokens.teacher })
  assert.equal(regen.body.id, classId)
  assert.match(regen.body.code, /^\d{6}$/)
  assert.notEqual(regen.body.code, before)

  await expectCode('POST', '/api/classes/join', 'CLS_CODE_INVALID', { token: tokens.other, body: { code: before } }, '（旧码）')

  const removed = await api('DELETE', `/api/classes/${classId}/members/${tokens.studentId}`, { token: tokens.teacher })
  assert.equal(removed.status, 204)
  assert.ok(await prisma.assignmentSubmission.findFirst({ where: { assignmentId: owned.assignmentIds[0] } }), '历史提交需保留')
  await expectCode('DELETE', `/api/classes/${classId}/members/${tokens.studentId}`, 'COMMON_NOT_FOUND', { token: tokens.teacher })

  // 重新入班，供 E104 回收错题使用
  const rejoin = await api('POST', '/api/classes/join', { token: tokens.student, body: { code: regen.body.code } })
  assert.equal(rejoin.status, 200)
})

test('E104 错题回收：正文空跳过 / 按 imageId 去重 / 非本班 404', async () => {
  const aid = owned.assignmentIds[0]
  const notebook = await prisma.notebook.findFirst({ where: { userId: tokens.studentId }, select: { id: true, entryCount: true } })
  assert.ok(notebook, '种子错题本缺失')
  owned.notebookIds.push(notebook.id)
  const img = await prisma.submissionImage.findFirst({ where: { submissionId: owned.submissionIds[0] } })

  const body = {
    notebookId: notebook.id,
    items: [{ text: '顶点在区间内的最小值', imageId: img.id, subject: 'MATH' }, { text: '', imageId: null }],
  }
  const res = await api('POST', `/api/assignments/${aid}/to-entry`, { token: tokens.student, body })
  assert.equal(res.status, 201)
  assert.equal(res.body.created.length, 1)
  assert.equal(res.body.created[0].sourceImageId, img.id)
  assert.equal(res.body.skipped[0].reason, 'EMPTY')
  owned.entryIds.push(res.body.created[0].entryId)

  const again = await api('POST', `/api/assignments/${aid}/to-entry`, { token: tokens.student, body })
  assert.equal(again.body.created.length, 0)
  assert.equal(again.body.skipped[0].reason, 'DUPLICATE_IMAGE')

  const created = await prisma.wrongEntry.findUnique({ where: { id: res.body.created[0].entryId } })
  assert.equal(created.source, 'EXTERNAL')
  assert.ok(created.sourceMeta.includes(aid))
  assert.equal((await prisma.notebook.findUnique({ where: { id: notebook.id } })).entryCount, notebook.entryCount + 1)

  await expectCode('POST', `/api/assignments/${aid}/to-entry`, 'COMMON_NOT_FOUND', { token: tokens.other, body })
  await expectCode('POST', `/api/assignments/${aid}/to-entry`, 'COMMON_VALIDATION', { token: tokens.student, body: { notebookId: notebook.id, items: [] } })
})
