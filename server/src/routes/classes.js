// 班级与成员路由（ENG-002 §3.9：E81–E91，清单 76/79 的教师侧数据底座）
const express = require('express')
const prisma = require('../prisma')
const { ok, errors, parsePagination, listEnvelope, errByCode } = require('../utils/response')
const { withAuth } = require('../middleware/auth')
const { withClassTeacher, withClassMember, requireRole, assertWritableClass } = require('../middleware/guards')
const { audit } = require('../utils/audit')
const c = require('../services/collab')

const router = express.Router()

const STAGES = ['PRIMARY', 'JUNIOR', 'SENIOR', 'COLLEGE']
const SORTS = { createdAt: 'createdAt', updatedAt: 'updatedAt', name: 'name' }

function assertName(name) {
  if (!name || !String(name).trim()) throw errors.validation('name 不能为空', { field: 'name' })
  const trimmed = String(name).trim()
  if (trimmed.length > 30) throw errors.validation('班级名称长度需在 1–30 个字符之间', { field: 'name', max: 30 })
  return trimmed
}

function assertSubject(subject, field = 'subject') {
  if (subject === undefined || subject === null || subject === '') return null
  if (!c.SUBJECTS.includes(subject)) throw errors.validation('subject 取值不在枚举内', { field, allowed: c.SUBJECTS })
  return subject
}

function assertStage(stage, field = 'stage') {
  if (stage === undefined || stage === null || stage === '') return null
  if (!STAGES.includes(stage)) throw errors.validation('stage 取值不在枚举内', { field, allowed: STAGES })
  return stage
}

async function withStudentCount(rows) {
  const counts = await Promise.all(rows.map((r) => c.studentCountOfClass(r.id)))
  return rows.map((r, i) => ({ ...r, studentCount: counts[i] }))
}

// E81 POST /api/classes（仅教师/管理员可建班）
router.post('/', withAuth, requireRole('TEACHER', 'ADMIN'), async (req, res, next) => {
  try {
    const body = req.body || {}
    const name = assertName(body.name)
    const subject = assertSubject(body.subject)
    const stage = assertStage(body.stage)
    const grade = body.grade != null ? String(body.grade).trim() : null
    const dup = await prisma.class.findFirst({ where: { teacherId: req.user.id, name } })
    if (dup) throw errByCode('COMMON_CONFLICT', '已同名班级', { field: 'name' })

    const code = await c.uniqueClassCode()
    const created = await prisma.$transaction(async (tx) => {
      const klass = await tx.class.create({
        data: { teacherId: req.user.id, name, code, subject, grade, stage },
      })
      await tx.classMember.create({ data: { classId: klass.id, userId: req.user.id, role: 'TEACHER' } })
      return klass
    })
    await audit({ userId: req.user.id, action: 'CLASS_CREATE', targetType: 'class', targetId: created.id, message: `创建班级「${name}」`, req })
    ok(res, c.classOut(created, { studentCount: 0, myRole: 'TEACHER' }), 201)
  } catch (e) {
    next(e)
  }
})

// E82 GET /api/classes?scope=teaching|joined
router.get('/', withAuth, async (req, res, next) => {
  try {
    const { page, pageSize, offset, sort, order } = parsePagination(req)
    const scope = req.query.scope || (req.user.role === 'TEACHER' || req.user.role === 'ADMIN' ? 'teaching' : 'joined')
    if (!['teaching', 'joined'].includes(scope)) {
      throw errors.validation('scope 取值仅 teaching|joined', { field: 'scope' })
    }
    const where = {}
    if (req.user.role !== 'ADMIN') {
      if (scope === 'teaching') where.teacherId = req.user.id
      else where.members = { some: { userId: req.user.id } }
    }
    if (req.query.q) where.name = { contains: String(req.query.q) }
    if (req.query.status) {
      if (!c.CLASS_STATUSES.includes(String(req.query.status))) {
        throw errors.validation('status 取值不在枚举内', { field: 'status', allowed: c.CLASS_STATUSES })
      }
      where.status = String(req.query.status)
    }
    const [rows, total, mineRows] = await Promise.all([
      prisma.class.findMany({
        where,
        include: { teacher: { select: { id: true, name: true } } },
        orderBy: { [SORTS[sort] || 'createdAt']: order },
        skip: offset,
        take: pageSize,
      }),
      prisma.class.count({ where }),
      prisma.classMember.findMany({ where: { userId: req.user.id }, select: { classId: true, role: true } }),
    ])
    const roleByClass = new Map(mineRows.map((m) => [m.classId, m.role]))
    // 与 E83 同口径：成员行优先，教师自建/管理员兜底按全局 role 回推
    const myRoleOf = (r) => (r.teacherId === req.user.id ? 'TEACHER' : roleByClass.get(r.id) ?? (req.user.role === 'ADMIN' ? 'TEACHER' : null))
    const counted = await withStudentCount(rows.map((r) => c.classOut(r, { studentCount: 0, myRole: myRoleOf(r) })))
    ok(res, listEnvelope(counted, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E85 POST /api/classes/join（学生凭码入班；先于 /:id 注册避免路径歧义）
router.post('/join', withAuth, async (req, res, next) => {
  try {
    const code = String((req.body || {}).code || '').trim()
    if (!/^\d{6}$/.test(code)) throw errByCode('CLS_CODE_INVALID', '加入码不存在或已失效')
    const klass = await prisma.class.findUnique({ where: { code } })
    if (!klass) throw errByCode('CLS_CODE_INVALID', '加入码不存在或已失效')
    if (klass.status === 'ARCHIVED') throw errByCode('CLS_ARCHIVED', '班级已归档，禁止加入')

    const exist = await prisma.classMember.findUnique({
      where: { classId_userId: { classId: klass.id, userId: req.user.id } },
    })
    if (exist) throw errByCode('CLS_ALREADY_MEMBER', '已在该班，重复加入', { classId: klass.id })

    const member = await prisma.classMember.create({
      data: { classId: klass.id, userId: req.user.id, role: req.user.role === 'TEACHER' ? 'TEACHER' : 'STUDENT' },
    })
    await audit({ userId: req.user.id, action: 'CLASS_JOIN', targetType: 'class', targetId: klass.id, message: `加入班级「${klass.name}」`, req })
    ok(res, { classId: klass.id, name: klass.name, role: member.role, joinedAt: member.joinedAt })
  } catch (e) {
    next(e)
  }
})

// E83 GET /api/classes/{id}
router.get('/:id', withAuth, withClassMember(), async (req, res, next) => {
  try {
    const klass = await prisma.class.findUnique({
      where: { id: req.params.id },
      include: { teacher: { select: { id: true, name: true } } },
    })
    const mine = await prisma.classMember.findUnique({
      where: { classId_userId: { classId: klass.id, userId: req.user.id } },
    })
    const studentCount = await c.studentCountOfClass(klass.id)
    // ADMIN 兜底放行时并无成员行，按全局 role 回推班内身份
    const myRole = mine?.role ?? (req.user.role === 'ADMIN' ? 'TEACHER' : null)
    ok(res, c.classOut(klass, { studentCount, myRole, joinedAt: mine?.joinedAt ?? klass.createdAt }))
  } catch (e) {
    next(e)
  }
})

// E84 PATCH /api/classes/{id}
router.patch('/:id', withAuth, withClassTeacher(), async (req, res, next) => {
  try {
    const klass = await prisma.class.findUnique({ where: { id: req.params.id } })
    const body = req.body || {}
    const archiveOnly = body.status !== undefined && Object.keys(body).length === 1
    if (klass.status === 'ARCHIVED' && !archiveOnly) {
      throw errByCode('CLS_ARCHIVED', '班级已归档，禁止修改', { classId: klass.id })
    }
    const data = {}
    if (body.name !== undefined) data.name = assertName(body.name)
    if (body.subject !== undefined) data.subject = assertSubject(body.subject)
    if (body.stage !== undefined) data.stage = assertStage(body.stage)
    if (body.grade !== undefined) data.grade = body.grade == null ? null : String(body.grade).trim()
    if (body.status !== undefined) {
      if (!c.CLASS_STATUSES.includes(body.status)) {
        throw errors.validation('status 取值不在枚举内', { field: 'status', allowed: c.CLASS_STATUSES })
      }
      data.status = body.status
    }
    if (!Object.keys(data).length) throw errors.validation('无待更新字段')
    if (data.name && data.name !== klass.name) {
      const dup = await prisma.class.findFirst({ where: { teacherId: klass.teacherId, name: data.name } })
      if (dup) throw errByCode('COMMON_CONFLICT', '已同名班级', { field: 'name' })
    }
    const updated = await prisma.class.update({
      where: { id: klass.id },
      data,
      include: { teacher: { select: { id: true, name: true } } },
    })
    const studentCount = await c.studentCountOfClass(klass.id)
    ok(res, c.classOut(updated, { studentCount }))
  } catch (e) {
    next(e)
  }
})

// E86 GET /api/classes/{id}/members
router.get('/:id/members', withAuth, withClassMember(), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = { classId: req.params.id }
    if (req.query.role) {
      if (!['TEACHER', 'STUDENT'].includes(String(req.query.role))) {
        throw errors.validation('role 取值不在枚举内', { field: 'role', allowed: ['TEACHER', 'STUDENT'] })
      }
      where.role = String(req.query.role)
    }
    if (req.query.q) where.user = { name: { contains: String(req.query.q) } }

    const [rows, total] = await Promise.all([
      prisma.classMember.findMany({
        where,
        include: { user: { select: { id: true, name: true, email: true, isActive: true, lastLoginAt: true } } },
        orderBy: { joinedAt: 'asc' },
        skip: offset,
        take: pageSize,
      }),
      prisma.classMember.count({ where }),
    ])

    const assignmentIds = (await prisma.assignmentClass.findMany({
      where: { classId: req.params.id, assignment: { status: { not: 'DRAFT' } } },
      select: { assignmentId: true },
    })).map((l) => l.assignmentId)

    const isTeacherView = req.myClassRole === 'TEACHER' || req.user.role === 'ADMIN'
    const items = await Promise.all(rows.map(async (r) => {
      const [entryCount, submitted] = await Promise.all([
        prisma.wrongEntry.count({ where: { userId: r.userId } }),
        assignmentIds.length
          ? prisma.assignmentSubmission.count({ where: { studentId: r.userId, assignmentId: { in: assignmentIds } } })
          : Promise.resolve(0),
      ])
      return {
        userId: r.userId,
        name: r.user.name,
        role: r.role,
        email: isTeacherView ? r.user.email : null,
        isActive: isTeacherView ? r.user.isActive : true,
        lastActiveAt: isTeacherView ? r.user.lastLoginAt : null,
        joinedAt: r.joinedAt,
        entryCount,
        submissionRate: c.pct(submitted, assignmentIds.length),
      }
    }))
    ok(res, listEnvelope(items, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E87 DELETE /api/classes/{id}/members/{userId}
router.delete('/:id/members/:userId', withAuth, withClassTeacher(), async (req, res, next) => {
  try {
    const klass = await prisma.class.findUnique({ where: { id: req.params.id } })
    if (req.params.userId === klass.teacherId) {
      throw errByCode('COMMON_CONFLICT', '教师本人不可移出，请先归档或删除班级')
    }
    const member = await prisma.classMember.findUnique({
      where: { classId_userId: { classId: klass.id, userId: req.params.userId } },
    })
    if (!member) throw errors.notFound('该用户不在此班级')
    // 历史提交保留（assignment_submissions 不级联删），仅断开成员关系
    await prisma.classMember.delete({ where: { id: member.id } })
    await audit({ userId: req.user.id, action: 'CLASS_MEMBER_REMOVE', targetType: 'class', targetId: klass.id, message: `移出成员 #${req.params.userId}`, req })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// E88 GET /api/classes/{id}/students/{userId}
router.get('/:id/students/:userId', withAuth, withClassTeacher(), async (req, res, next) => {
  try {
    const member = await prisma.classMember.findUnique({
      where: { classId_userId: { classId: req.params.id, userId: req.params.userId } },
    })
    if (!member) throw errByCode('COMMON_NOT_FOUND', '该学生不在此班级')
    ok(res, await c.studentLearnDetail(req.params.userId, { classId: req.params.id }))
  } catch (e) {
    next(e)
  }
})

// E89 GET /api/classes/{id}/overview
router.get('/:id/overview', withAuth, withClassTeacher(), async (req, res, next) => {
  try {
    assertWritableClass(req)
    ok(res, await c.teachingOverview(req.params.id))
  } catch (e) {
    next(e)
  }
})

// E90 POST /api/classes/{id}/code/regenerate
router.post('/:id/code/regenerate', withAuth, withClassTeacher(), async (req, res, next) => {
  try {
    const code = await c.uniqueClassCode()
    await prisma.class.update({ where: { id: req.params.id }, data: { code } })
    await audit({ userId: req.user.id, action: 'CLASS_CODE_REGENERATE', targetType: 'class', targetId: req.params.id, message: '重置班级加入码', req })
    ok(res, { id: req.params.id, code })
  } catch (e) {
    next(e)
  }
})

// E91 DELETE /api/classes/{id}
router.delete('/:id', withAuth, withClassTeacher(), async (req, res, next) => {
  try {
    const classId = req.params.id
    const submissionCount = await prisma.assignmentSubmission.count({ where: { assignment: { classes: { some: { classId } } } } })
    if (submissionCount) {
      throw errByCode('COMMON_CONFLICT', '班级内作业已有提交记录，请改用归档', { submissionCount })
    }
    await prisma.class.delete({ where: { id: classId } })
    await audit({ userId: req.user.id, action: 'CLASS_DELETE', targetType: 'class', targetId: classId, message: '删除班级', req })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

module.exports = router
