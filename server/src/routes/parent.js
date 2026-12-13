// 家长协同只读路由（ENG-002 §3.11：E105–E114，清单 104/105/106 的数据底座）
// 写侧只有三件事：申请绑定、学生决策、解除绑定；E111–E113 全部为只读聚合。
const express = require('express')
const prisma = require('../prisma')
const { ok, errors, parsePagination, listEnvelope, errByCode } = require('../utils/response')
const { withAuth } = require('../middleware/auth')
const { withParentOf, requireRole } = require('../middleware/guards')
const { audit } = require('../utils/audit')
const c = require('../services/collab')

const router = express.Router()
const meRouter = express.Router()

const VIEW_STATUSES = ['PENDING', 'SUBMITTED', 'GRADED', 'LATE', 'MISSING']
const BINDING_STATUSES = c.BINDING_STATUSES
const DECISIONS = ['CONFIRM', 'REJECT']

function assertEnum(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw errors.validation(`${field} 取值不在枚举内`, { field, allowed })
  }
  return value
}

/** E110 孩子卡：绑定信息 + 概览 */
function childCard(row) {
  const s = row.summary
  return {
    userId: row.binding.studentId,
    name: row.binding.student?.name ?? null,
    className: row.klass.name,
    grade: row.klass.grade,
    bindingId: row.binding.id,
    boundAt: row.binding.confirmedAt,
    overview: {
      totalEntries: s.totalEntries,
      masteredRate: s.masteredRate,
      pendingAssignments: s.pendingAssignments,
      overdueReviews: s.overdueReviews,
    },
  }
}

/** E114 首页卡：扁平计数 + 最近活跃，供多孩聚合 */
function childBrief(row) {
  const s = row.summary
  return {
    userId: row.binding.studentId,
    name: row.binding.student?.name ?? null,
    className: row.klass.name,
    masteredRate: s.masteredRate,
    pendingAssignments: s.pendingAssignments,
    overdueReviews: s.overdueReviews,
    lastActivityAt: s.lastActivityAt,
  }
}

// E105 GET /api/me/parent-codes（家长码惰性生成）
meRouter.get('/parent-codes', withAuth, async (req, res, next) => {
  try {
    const code = await c.ensureParentCode(req.user.id)
    const bindings = await prisma.parentBinding.findMany({
      where: { studentId: req.user.id },
      include: { parent: { select: { id: true, name: true } } },
      orderBy: { requestedAt: 'desc' },
    })
    ok(res, { code, bindings: bindings.map(c.bindingOut) })
  } catch (e) {
    next(e)
  }
})

// E107 GET /api/me/parent-requests
meRouter.get('/parent-requests', withAuth, async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = { studentId: req.user.id }
    if (req.query.status) assertEnum(String(req.query.status), BINDING_STATUSES, 'status')
    if (req.query.status) where.status = String(req.query.status)
    const [rows, total] = await Promise.all([
      prisma.parentBinding.findMany({
        where,
        include: { parent: { select: { id: true, name: true } } },
        orderBy: { requestedAt: 'desc' },
        skip: offset,
        take: pageSize,
      }),
      prisma.parentBinding.count({ where }),
    ])
    ok(res, listEnvelope(rows.map(c.bindingOut), total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E108 POST /api/me/parent-requests/{id}/decision
meRouter.post('/parent-requests/:id/decision', withAuth, async (req, res, next) => {
  try {
    const decision = String((req.body || {}).decision || '')
    assertEnum(decision, DECISIONS, 'decision')
    const binding = await prisma.parentBinding.findFirst({
      where: { id: req.params.id, studentId: req.user.id },
    })
    if (!binding) throw errByCode('COMMON_NOT_FOUND', '资源不存在')
    if (binding.status !== 'PENDING') {
      throw errByCode('COMMON_CONFLICT', '该申请已处理', { status: binding.status })
    }
    const updated = await prisma.parentBinding.update({
      where: { id: binding.id },
      data: decision === 'CONFIRM'
        ? { status: 'CONFIRMED', confirmedAt: new Date() }
        : { status: 'REJECTED', confirmedAt: null },
    })
    await audit({
      userId: req.user.id,
      action: decision === 'CONFIRM' ? 'PARENT_BIND_CONFIRM' : 'PARENT_BIND_REJECT',
      targetType: 'parent_binding',
      targetId: updated.id,
      message: `${decision === 'CONFIRM' ? '确认' : '拒绝'}家长「${updated.parentName || '未命名'}」的绑定申请`,
      req,
    })
    ok(res, { id: updated.id, status: updated.status, confirmedAt: updated.confirmedAt })
  } catch (e) {
    next(e)
  }
})

// E106 POST /api/parent/bind
router.post('/bind', withAuth, requireRole('PARENT', 'ADMIN'), async (req, res, next) => {
  try {
    const code = String((req.body || {}).code || '').trim()
    if (!/^\d{6}$/.test(code)) throw errByCode('PAR_CODE_INVALID', '家长码无效')
    const student = await prisma.user.findUnique({
      where: { parentCode: code },
      select: { id: true, name: true, role: true },
    })
    if (!student || student.role === 'PARENT' || student.role === 'ADMIN') {
      throw errByCode('PAR_CODE_INVALID', '家长码无效')
    }
    if (student.id === req.user.id) throw errByCode('COMMON_FORBIDDEN', '不可绑定自己的家长码')
    const studentOut = { id: student.id, name: student.name }

    // 「同一 (parent, student) 仅一条非 REVOKED 记录」由这里兜底（SQLite 无 partial unique）
    const existing = await prisma.parentBinding.findFirst({
      where: { parentId: req.user.id, studentId: student.id, status: { not: 'REVOKED' } },
    })
    if (existing) {
      if (existing.status === 'CONFIRMED') throw errByCode('PAR_ALREADY_BOUND', '已与该学生绑定')
      if (existing.status === 'PENDING') throw errByCode('PAR_PENDING', '已有待确认的绑定申请')
      // REJECTED 复活为 PENDING：不新增行，唯一性口径不被打破
      const revived = await prisma.parentBinding.update({
        where: { id: existing.id },
        data: { status: 'PENDING', parentName: req.user.name, requestedAt: new Date(), confirmedAt: null },
      })
      ok(res, { id: revived.id, status: revived.status, student: studentOut, requestedAt: revived.requestedAt }, 201)
      return
    }

    const created = await prisma.parentBinding.create({
      data: { parentId: req.user.id, studentId: student.id, parentName: req.user.name, status: 'PENDING' },
    })
    await audit({
      userId: req.user.id,
      action: 'PARENT_BIND_REQUEST',
      targetType: 'parent_binding',
      targetId: created.id,
      message: `凭家长码向学生「${student.name}」发起绑定申请`,
      req,
    })
    ok(res, { id: created.id, status: created.status, student: studentOut, requestedAt: created.requestedAt }, 201)
  } catch (e) {
    next(e)
  }
})

// E109 DELETE /api/parent/bindings/{id}（绑定任一方均可解除，保留记录供审计）
router.delete('/bindings/:id', withAuth, async (req, res, next) => {
  try {
    const binding = await prisma.parentBinding.findUnique({ where: { id: req.params.id } })
    if (!binding) throw errByCode('COMMON_NOT_FOUND', '资源不存在')
    if (req.user.role !== 'ADMIN' && binding.parentId !== req.user.id && binding.studentId !== req.user.id) {
      throw errByCode('COMMON_FORBIDDEN', '只能解除与自己相关的绑定')
    }
    if (binding.status !== 'REVOKED') {
      await prisma.parentBinding.update({
        where: { id: binding.id },
        data: { status: 'REVOKED', revokedAt: new Date() },
      })
      await audit({
        userId: req.user.id,
        action: 'PARENT_BIND_REVOKE',
        targetType: 'parent_binding',
        targetId: binding.id,
        message: '解除家长-学生绑定',
        req,
      })
    }
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// E114 GET /api/parent/overview（多孩聚合；未绑定不报错，空列表即状态）
router.get('/overview', withAuth, requireRole('PARENT', 'ADMIN'), async (req, res, next) => {
  try {
    const rows = await c.confirmedChildren(req.user.id, req.user.role)
    const children = rows.map(childBrief)
    ok(res, {
      children,
      counters: {
        childCount: children.length,
        pendingAssignments: children.reduce((sum, r) => sum + r.pendingAssignments, 0),
        overdueReviews: children.reduce((sum, r) => sum + r.overdueReviews, 0),
      },
    })
  } catch (e) {
    next(e)
  }
})

// E110 GET /api/parent/children
router.get('/children', withAuth, requireRole('PARENT', 'ADMIN'), async (req, res, next) => {
  try {
    const rows = await c.confirmedChildren(req.user.id, req.user.role)
    if (!rows.length && req.user.role !== 'ADMIN') throw errByCode('PAR_NOT_BOUND', '尚未绑定任何孩子')
    ok(res, { items: rows.map(childCard) })
  } catch (e) {
    next(e)
  }
})

// E111 GET /api/parent/children/{userId}/overview（清单 104）
router.get('/children/:userId/overview', withAuth, withParentOf({ from: 'userIdParam' }), async (req, res, next) => {
  try {
    const detail = await c.studentLearnDetail(req.childId, { withRanking: false })
    // 家长只看自己孩子的脱敏快照，班级排名属他人数据
    delete detail.classRanking
    ok(res, detail)
  } catch (e) {
    next(e)
  }
})

// E112 GET /api/parent/children/{userId}/review-progress（清单 105）
router.get('/children/:userId/review-progress', withAuth, withParentOf({ from: 'userIdParam' }), async (req, res, next) => {
  try {
    const now = new Date()
    const year = req.query.year === undefined ? now.getFullYear() : Number(req.query.year)
    const month = req.query.month === undefined ? now.getMonth() + 1 : Number(req.query.month)
    if (!Number.isInteger(year) || year < 1970 || year > 2200) {
      throw errors.validation('year 取值非法', { field: 'year', min: 1970, max: 2200 })
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw errors.validation('month 取值需在 1–12', { field: 'month', min: 1, max: 12 })
    }
    ok(res, await c.reviewProgress(req.childId, year, month))
  } catch (e) {
    next(e)
  }
})

// E113 GET /api/parent/children/{userId}/homework（清单 106）
router.get('/children/:userId/homework', withAuth, withParentOf({ from: 'userIdParam' }), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const subject = req.query.subject ? String(req.query.subject) : null
    const status = req.query.status ? String(req.query.status) : null
    if (subject) assertEnum(subject, c.SUBJECTS, 'subject')
    if (status) assertEnum(status, VIEW_STATUSES, 'status')

    const { rows, subjects, summary } = await c.childHomework(req.childId, { subject, status })
    const items = rows.slice(offset, offset + pageSize).map((r) => ({
      id: r.a.id,
      title: r.a.title,
      subject: r.a.subject ?? null,
      teacher: r.a.author?.name ?? null,
      description: r.a.description ?? null,
      requirement: r.a.requirement ?? null,
      deadline: c.dateOnly(r.a.deadline),
      deadlineTime: r.a.deadlineTime,
      status: r.view.status,
      late: r.view.late,
      missing: r.view.missing,
      daysLeft: r.view.daysLeft,
      submission: c.submissionOut(r.sub, { withItems: false }),
    }))
    ok(res, { ...listEnvelope(items, rows.length, page, pageSize), subjects, summary })
  } catch (e) {
    next(e)
  }
})

module.exports = router
module.exports.meRouter = meRouter
