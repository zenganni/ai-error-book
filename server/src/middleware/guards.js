// 协同域守卫（ENG-002 V2.2 §4.2）：classes / assignments / parent 三组端点的准入判定。
// §4.1 原则「全局 role 定入口，关系表定数据范围」→ 守卫只查关系表
// （class_members / assignment_classes / parent_bindings），ADMIN 兜底放行与 withAdmin 一致。
const prisma = require('../prisma')
const { errByCode } = require('../utils/response')

/** 把 async 校验函数包成 Express 中间件（成功 next()，失败 next(err)） */
function guard(fn) {
  return (req, res, next) => { fn(req).then(() => next(), next) }
}

/**
 * 解析请求涉及的班级 id：
 *  - classId       :params.id / :classId 即班级 id（E83–E91）
 *  - assignmentId  :params.id 是作业 id，反查其可见班级（E94–E104）
 *  - bodyClassIds  body.classIds 数组（E92 布置作业）
 */
async function classIdsOf(req, from) {
  if (from === 'assignmentId') {
    const assignment = await prisma.assignment.findUnique({
      where: { id: req.params.id },
      select: { id: true, classes: { select: { classId: true } } },
    })
    if (!assignment) throw errByCode('COMMON_NOT_FOUND', '资源不存在')
    return assignment.classes.map((l) => l.classId)
  }
  if (from === 'bodyClassIds') {
    const ids = Array.isArray(req.body && req.body.classIds) ? req.body.classIds.filter(Boolean) : []
    if (!ids.length) throw errByCode('COMMON_VALIDATION', '至少选择一个班级', { field: 'classIds' })
    return [...new Set(ids)]
  }
  const id = req.params.id || req.params.classId
  if (!id) throw errByCode('COMMON_VALIDATION', '缺少班级 id')
  return [id]
}

async function loadClasses(classIds) {
  const classes = await prisma.class.findMany({
    where: { id: { in: classIds } },
    select: { id: true, status: true, teacherId: true, name: true },
  })
  // ACC-07：不存在与不属于当前用户同样返回 404，不泄露资源存在性
  if (classes.length !== classIds.length) throw errByCode('COMMON_NOT_FOUND', '资源不存在')
  return classes
}

/**
 * 作业资源级守卫的拒绝码：`from==='assignmentId'` 时统一 404 COMMON_NOT_FOUND。
 * ACC-07「不存在与不属于当前用户不区分」+ TC-503：作业 id 不能当成存在性探针，
 * 否则「别人的作业」403 与「不存在的作业」404 的差异会泄露 id 是否存在（LQR-09）。
 */
function assignmentDenied(from, code, message) {
  return from === 'assignmentId' ? errByCode('COMMON_NOT_FOUND', '资源不存在') : errByCode(code, message)
}

/** 教师侧：请求涉及的每个班级都必须是 class_members(role=TEACHER) */
function withClassTeacher({ from = 'classId' } = {}) {
  return guard(async (req) => {
    const classIds = await classIdsOf(req, from)
    req.classes = await loadClasses(classIds)
    req.classIds = classIds
    if (req.user.role === 'ADMIN') return
    const rows = await prisma.classMember.findMany({
      where: { userId: req.user.id, classId: { in: classIds }, role: 'TEACHER' },
      select: { classId: true },
    })
    const granted = new Set(rows.map((r) => r.classId))
    if (!classIds.every((id) => granted.has(id))) {
      throw assignmentDenied(from, 'CLS_NOT_TEACHER', '需要该班级的教师身份')
    }
  })
}

/**
 * 成员侧：TEACHER 或 STUDENT 均可。
 * requireAll=true 用于必须覆盖全部可见班级的写操作；默认命中其一即可。
 */
function withClassMember({ from = 'classId', requireAll = false } = {}) {
  return guard(async (req) => {
    const classIds = await classIdsOf(req, from)
    req.classes = await loadClasses(classIds)
    req.classIds = classIds
    if (req.user.role === 'ADMIN') return
    const rows = await prisma.classMember.findMany({
      where: { userId: req.user.id, classId: { in: classIds }, role: { in: ['TEACHER', 'STUDENT'] } },
      select: { classId: true, role: true },
    })
    const hit = new Set(rows.map((r) => r.classId))
    const pass = requireAll ? classIds.every((id) => hit.has(id)) : classIds.some((id) => hit.has(id))
    if (!pass) throw assignmentDenied(from, 'ASG_NOT_MEMBER', '不是该班级（或作业可见班级）的成员')
    req.myClassRole = rows[0].role
  })
}

const childIdOf = (req, from) =>
  from === 'studentIdParam' ? req.params.studentId
  : from === 'queryStudentId' ? req.query.studentId
  : req.params.userId

/** 家长侧：存在 CONFIRMED 绑定；allowSelf 允许学生访问自己的数据（E100 本人读图） */
function withParentOf({ from = 'userIdParam', allowSelf = false } = {}) {
  return guard(async (req) => {
    const childId = childIdOf(req, from)
    if (!childId) throw errByCode('COMMON_VALIDATION', '缺少孩子 user id', { field: 'userId' })
    if (allowSelf && childId === req.user.id) {
      req.childId = childId
      req.childScope = 'SELF'
      return
    }
    if (req.user.role === 'ADMIN') {
      req.childId = childId
      req.childScope = 'ADMIN'
      return
    }
    const binding = await prisma.parentBinding.findFirst({
      where: { parentId: req.user.id, studentId: childId, status: 'CONFIRMED' },
    })
    if (!binding) throw errByCode('PAR_NOT_BOUND', '未与该学生建立有效绑定')
    req.childId = childId
    req.parentBinding = binding
    req.childScope = 'PARENT'
  })
}

/** 入口身份判定：对应契约里 "withAuth（role=X/Y）" 的括注 */
function requireRole(...roles) {
  return guard(async (req) => {
    if (!roles.includes(req.user.role)) {
      throw errByCode('COMMON_FORBIDDEN', '当前身份不可执行该操作', { role: req.user.role, allowed: roles })
    }
  })
}

/** 任一守卫放行即通过（E98/E100 的「本班教师 / 已绑定家长」双语义） */
function anyOf(...middlewares) {
  return (req, res, finalNext) => {
    let index = 0
    let firstError = null
    const attempt = () => {
      if (index >= middlewares.length) return finalNext(firstError)
      const mw = middlewares[index++]
      let settled = false
      mw(req, res, (err) => {
        if (settled) return
        settled = true
        if (!err) return finalNext()
        firstError = firstError || err
        attempt()
      })
    }
    attempt()
  }
}

/** 归档班级禁写入（CLS_ARCHIVED）：教师侧读路由不拦，写路由显式调用 */
function assertWritableClass(req) {
  const archived = (req.classes || []).find((c) => c.status === 'ARCHIVED')
  if (archived) throw errByCode('CLS_ARCHIVED', `班级「${archived.name}」已归档，禁止写入`, { classId: archived.id })
}

module.exports = {
  withClassTeacher,
  withClassMember,
  withParentOf,
  requireRole,
  anyOf,
  assertWritableClass,
}
