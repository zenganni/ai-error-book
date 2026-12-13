// 协同域守卫越权用例（ENG-002 V2.2 §4.2，设计方案 M3 退出标准：越权用例逐条返回预期码）。
// 前置：目标库已 npm run db:setup（PG 为准，需存在 seed 的演示账号/班级/作业/绑定）。
// 运行：npm test
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const prisma = require('../src/prisma')
const {
  withClassTeacher, withClassMember, withParentOf, requireRole, anyOf, assertWritableClass,
} = require('../src/middleware/guards')

const DEMO_CLASS_CODE = '482157'
const DEMO_ASSIGNMENT = '二次函数区间最值 · 课后练习'

/** 执行中间件：放行返回 null，拒绝返回 ApiError */
function run(mw, req) {
  return new Promise((resolve) => mw(req, {}, (err) => resolve(err || null)))
}
const reqOf = (who, { params = {}, body = {}, query = {} } = {}) => ({ user: who, params, body, query })

const ctx = {}
const cleanup = []

before(async () => {
  const users = await prisma.user.findMany({
    where: { email: { in: ['teacher@example.com', 'student@example.com', 'wu@example.com', 'parent@example.com', 'aunt@example.com', 'admin@localhost'] } },
  })
  const byEmail = Object.fromEntries(users.map((u) => [u.email, { id: u.id, role: u.role, name: u.name }]))
  ctx.teacher = byEmail['teacher@example.com']
  ctx.student = byEmail['student@example.com']
  ctx.mate = byEmail['wu@example.com']
  ctx.parent = byEmail['parent@example.com']
  ctx.aunt = byEmail['aunt@example.com']
  ctx.admin = byEmail['admin@localhost']
  assert.ok(ctx.teacher && ctx.student && ctx.parent, '缺少演示账号，请先跑 db:seed')

  ctx.class = await prisma.class.findUnique({ where: { code: DEMO_CLASS_CODE } })
  ctx.assignment = await prisma.assignment.findFirst({ where: { title: DEMO_ASSIGNMENT } })
  assert.ok(ctx.class && ctx.assignment, '缺少演示班级/作业，请先跑 db:seed')

  // 归档班级专用（覆盖 CLS_ARCHIVED 分支），测后删除
  ctx.archived = await prisma.class.create({
    data: { teacherId: ctx.teacher.id, name: '守卫用例 · 归档班', code: 'ZT9001', status: 'ARCHIVED' },
  })
  cleanup.push(() => prisma.class.delete({ where: { id: ctx.archived.id } }))
})

after(async () => {
  for (const fn of cleanup.reverse()) await fn()
  await prisma.$disconnect()
})

test('withClassTeacher / classId：本班教师与 ADMIN 放行，学生与班外人 403 CLS_NOT_TEACHER', async () => {
  const mw = withClassTeacher()
  const p = { id: ctx.class.id }
  assert.equal(await run(mw, reqOf(ctx.teacher, { params: p })), null)
  assert.equal(await run(mw, reqOf(ctx.admin, { params: p })), null)
  for (const who of [ctx.student, ctx.mate, ctx.parent]) {
    const err = await run(mw, reqOf(who, { params: p }))
    assert.equal(err.code, 'CLS_NOT_TEACHER', `${who.name} 不应通过教师守卫`)
    assert.equal(err.http, 403)
  }
})

test('withClassTeacher / assignmentId：按作业可见班级反查教师身份', async () => {
  const mw = withClassTeacher({ from: 'assignmentId' })
  assert.equal(await run(mw, reqOf(ctx.teacher, { params: { id: ctx.assignment.id } })), null)
  // 作业域统一 404（ACC-07 + TC-503）：别人的作业与不存在的作业同码，不泄露 id 是否存在
  assert.equal((await run(mw, reqOf(ctx.student, { params: { id: ctx.assignment.id } }))).code, 'COMMON_NOT_FOUND')
  assert.equal((await run(mw, reqOf(ctx.teacher, { params: { id: 'asg_not_exist' } }))).code, 'COMMON_NOT_FOUND')
})

test('withClassTeacher / bodyClassIds：缺班级 422，含他班 403，不存在的班 404（ACC-07 不泄露存在性）', async () => {
  const mw = withClassTeacher({ from: 'bodyClassIds' })
  assert.equal((await run(mw, reqOf(ctx.teacher, { body: {} }))).code, 'COMMON_VALIDATION')
  assert.equal(await run(mw, reqOf(ctx.teacher, { body: { classIds: [ctx.class.id] } })), null)
  assert.equal((await run(mw, reqOf(ctx.teacher, { body: { classIds: [ctx.class.id, ctx.archived.id] } }))).code, 'CLS_NOT_TEACHER')
  assert.equal((await run(mw, reqOf(ctx.teacher, { body: { classIds: ['cls_not_exist'] } }))).code, 'COMMON_NOT_FOUND')
})

test('withClassMember：教师/学生皆可，班外人 403 ASG_NOT_MEMBER，并回写 myClassRole', async () => {
  const mw = withClassMember()
  const reqS = reqOf(ctx.student, { params: { id: ctx.class.id } })
  assert.equal(await run(mw, reqS), null)
  assert.equal(reqS.myClassRole, 'STUDENT')
  const reqT = reqOf(ctx.teacher, { params: { classId: ctx.class.id } })
  assert.equal(await run(mw, reqT), null)
  assert.equal(reqT.myClassRole, 'TEACHER')
  assert.equal((await run(mw, reqOf(ctx.parent, { params: { id: ctx.class.id } }))).code, 'ASG_NOT_MEMBER')
})

test('withClassMember / assignmentId：作业所属班成员可读写该作业，班外人 404', async () => {
  const mw = withClassMember({ from: 'assignmentId' })
  assert.equal(await run(mw, reqOf(ctx.student, { params: { id: ctx.assignment.id } })), null)
  assert.equal(await run(mw, reqOf(ctx.mate, { params: { id: ctx.assignment.id } })), null)
  // 与「不存在的作业 id」同一响应：TC-503「不存在id与不属于我的id统一404」
  assert.equal((await run(mw, reqOf(ctx.parent, { params: { id: ctx.assignment.id } }))).code, 'COMMON_NOT_FOUND')
  assert.equal((await run(mw, reqOf(ctx.parent, { params: { id: 'asg_not_exist' } }))).code, 'COMMON_NOT_FOUND')
})

test('withParentOf：CONFIRMED 绑定放行，PENDING 申请 403 PAR_NOT_BOUND，本人需显式 allowSelf', async () => {
  const p = { userId: ctx.student.id }
  const reqP = reqOf(ctx.parent, { params: p })
  assert.equal(await run(withParentOf(), reqP), null)
  assert.equal(reqP.childId, ctx.student.id)
  assert.equal(reqP.childScope, 'PARENT')
  assert.equal((await run(withParentOf(), reqOf(ctx.aunt, { params: p }))).code, 'PAR_NOT_BOUND')
  assert.equal((await run(withParentOf(), reqOf(ctx.student, { params: p }))).code, 'PAR_NOT_BOUND')
  assert.equal(await run(withParentOf({ allowSelf: true }), reqOf(ctx.student, { params: p })), null)
  assert.equal(await run(withParentOf(), reqOf(ctx.admin, { params: p })), null)
})

test('withParentOf 取参形态：:userId / :studentId / ?studentId 一致生效', async () => {
  assert.equal(await run(withParentOf({ from: 'studentIdParam' }), reqOf(ctx.parent, { params: { studentId: ctx.student.id } })), null)
  assert.equal(await run(withParentOf({ from: 'queryStudentId' }), reqOf(ctx.parent, { query: { studentId: ctx.student.id } })), null)
  assert.equal((await run(withParentOf(), reqOf(ctx.parent, { params: {} }))).code, 'COMMON_VALIDATION')
})

test('requireRole：全局 role 决定入口（学生不可创建班级）', async () => {
  const mw = requireRole('TEACHER', 'ADMIN')
  assert.equal(await run(mw, reqOf(ctx.teacher)), null)
  assert.equal(await run(mw, reqOf(ctx.admin)), null)
  assert.equal((await run(mw, reqOf(ctx.student))).code, 'COMMON_FORBIDDEN')
})

test('anyOf：教师侧与家长侧任一通过即放行，全失败返回首个错误码', async () => {
  const mw = anyOf(withClassTeacher({ from: 'assignmentId' }), withParentOf({ from: 'queryStudentId', allowSelf: true }))
  const reqT = reqOf(ctx.teacher, { params: { id: ctx.assignment.id }, query: { studentId: ctx.student.id } })
  assert.equal(await run(mw, reqT), null)
  const reqP = reqOf(ctx.parent, { params: { id: ctx.assignment.id }, query: { studentId: ctx.student.id } })
  assert.equal(await run(mw, reqP), null)
  assert.equal(reqP.childScope, 'PARENT')
  const reqX = reqOf(ctx.mate, { params: { id: ctx.assignment.id }, query: { studentId: ctx.student.id } })
  assert.equal((await run(mw, reqX)).code, 'COMMON_NOT_FOUND')
})

test('assertWritableClass：归档班级写入返回 409 CLS_ARCHIVED', async () => {
  const archivedReq = reqOf(ctx.teacher)
  archivedReq.classes = [{ id: ctx.archived.id, name: ctx.archived.name, status: 'ARCHIVED' }]
  assert.throws(() => assertWritableClass(archivedReq), (err) => err.code === 'CLS_ARCHIVED' && err.http === 409)
  const live = reqOf(ctx.teacher, { params: { id: ctx.class.id } })
  assert.equal(await run(withClassTeacher(), live), null)
  assert.doesNotThrow(() => assertWritableClass(live))
})
