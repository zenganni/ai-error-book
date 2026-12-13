// 家长端路由（ENG-002 §3.7 · R101/R102/R103）
// 家长：绑定孩子、解除绑定、设置学习提醒、查看孩子学习概览
const express = require('express')
const crypto = require('crypto')
const prisma = require('../prisma')
const { ok, errors, parsePagination, listEnvelope, ApiError } = require('../utils/response')

const router = express.Router()

// GET /api/parents/bindings —— 家长绑定列表
router.get('/bindings', async (req, res, next) => {
  try {
    const rows = await prisma.parentBinding.findMany({
      where: { parentId: req.user.id, status: { not: 'REVOKED' } },
      orderBy: { requestedAt: 'desc' },
      include: { student: { select: { id: true, name: true, email: true } } },
    })
    const items = rows.map((b) => ({
      id: b.id,
      childId: b.studentId,
      childName: b.student.name,
      childEmail: b.student.email,
      parentName: b.parentName,
      createdAt: b.requestedAt,
    }))
    ok(res, { items })
  } catch (e) {
    next(e)
  }
})

// POST /api/parents/bindings —— 绑定孩子（凭 6 位绑定码）
router.post('/bindings', async (req, res, next) => {
  try {
    const { code, parentName } = req.body || {}
    if (!code || !String(code).trim()) throw errors.validation('请输入6位绑定码', { field: 'code' })
    if (!parentName || !String(parentName).trim()) throw errors.validation('请输入家长姓名', { field: 'parentName' })
    const bindCode = await prisma.bindingCode.findUnique({ where: { code: String(code).trim() } })
    if (!bindCode || bindCode.usedAt) throw errors.validation('绑定码无效或已使用', { field: 'code' })
    if (bindCode.expiresAt < new Date()) throw errors.validation('绑定码已过期', { field: 'code' })
    const existing = await prisma.parentBinding.findFirst({
      where: { parentId: req.user.id, studentId: bindCode.studentId, status: { not: 'REVOKED' } },
    })
    if (existing) throw new ApiError('PARENT_ALREADY_BOUND', 409, '已绑定该孩子')
    const result = await prisma.$transaction([
      prisma.bindingCode.update({ where: { id: bindCode.id }, data: { usedAt: new Date() } }),
      prisma.parentBinding.create({ data: { parentId: req.user.id, studentId: bindCode.studentId, parentName: String(parentName).trim(), status: 'CONFIRMED', confirmedAt: new Date() } }),
    ])
    const child = await prisma.user.findUnique({ where: { id: bindCode.studentId }, select: { id: true, name: true, email: true } })
    ok(res, { id: result[1].id, childId: child.id, childName: child.name, parentName: result[1].parentName }, 201)
  } catch (e) {
    next(e)
  }
})

// POST /api/parents/bindcode —— 学生生成6位绑定码（24h有效）
router.post('/bindcode', async (req, res, next) => {
  try {
    // 仅 STUDENT 角色可生成
    if (req.user.role !== 'STUDENT' && req.user.role !== 'USER') {
      throw errors.forbidden('仅学生可生成绑定码')
    }
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    // 清理该学生未使用的旧码
    await prisma.bindingCode.deleteMany({ where: { studentId: req.user.id, usedAt: null } })
    const row = await prisma.bindingCode.create({
      data: { studentId: req.user.id, code, expiresAt }
    })
    ok(res, { id: row.id, code, expiresAt }, 201)
  } catch (e) {
    next(e)
  }
})

// DELETE /api/parents/bindings/:id —— 解除绑定
router.delete('/bindings/:id', async (req, res, next) => {
  try {
    const binding = await prisma.parentBinding.findFirst({
      where: { id: req.params.id, parentId: req.user.id },
    })
    if (!binding) throw errors.notFound('绑定关系不存在')
    await prisma.parentBinding.delete({ where: { id: binding.id } })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// GET /api/parents/children/:childId/stats —— 孩子学习概览（只读）
router.get('/children/:childId/stats', async (req, res, next) => {
  try {
    const binding = await prisma.parentBinding.findFirst({
      where: { parentId: req.user.id, studentId: req.params.childId },
    })
    if (!binding) throw errors.forbidden('未绑定该孩子，无权查看')
    const [total, mastered, todayReview] = await Promise.all([
      prisma.wrongEntry.count({ where: { userId: req.params.childId } }),
      prisma.wrongEntry.count({ where: { userId: req.params.childId, mastery: 'MASTERED' } }),
      prisma.reviewLog.count({
        where: {
          userId: req.params.childId,
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
    ])
    const masteredRate = total ? Math.round((mastered / total) * 1000) / 10 : 0
    ok(res, { total, mastered, masteredRate, todayReview })
  } catch (e) {
    next(e)
  }
})

// GET /api/parents/children/:childId/reminder —— 学习提醒设置
router.get('/children/:childId/reminder', async (req, res, next) => {
  try {
    const binding = await prisma.parentBinding.findFirst({
      where: { parentId: req.user.id, studentId: req.params.childId },
    })
    if (!binding) throw errors.forbidden('未绑定该孩子')
    let r = await prisma.studyReminder.findUnique({
      where: { parentId_childId: { parentId: req.user.id, childId: req.params.childId } },
    })
    if (!r) {
      r = await prisma.studyReminder.create({
        data: { parentId: req.user.id, childId: req.params.childId },
      })
    }
    ok(res, r)
  } catch (e) {
    next(e)
  }
})

// PATCH /api/parents/children/:childId/reminder —— 更新学习提醒设置
router.patch('/children/:childId/reminder', async (req, res, next) => {
  try {
    const binding = await prisma.parentBinding.findFirst({
      where: { parentId: req.user.id, studentId: req.params.childId },
    })
    if (!binding) throw errors.forbidden('未绑定该孩子')
    const body = req.body || {}
    const data = {}
    if (body.enabled !== undefined) data.enabled = !!body.enabled
    if (body.frequency !== undefined) {
      if (!['daily', 'weekly', 'off'].includes(body.frequency)) throw errors.validation('frequency 取值非法', { field: 'frequency' })
      data.frequency = body.frequency
    }
    if (body.threshold !== undefined) {
      const t = Number(body.threshold)
      if (!Number.isFinite(t) || t < 1 || t > 30) throw errors.validation('threshold 需在 1–30 之间', { field: 'threshold' })
      data.threshold = Math.round(t)
    }
    const r = await prisma.studyReminder.upsert({
      where: { parentId_childId: { parentId: req.user.id, childId: req.params.childId } },
      update: data,
      create: { parentId: req.user.id, childId: req.params.childId, ...data },
    })
    ok(res, r)
  } catch (e) {
    next(e)
  }
})

// POST /api/parents/children/:childId/reminder/send —— 模拟推送学习提醒（R103）
router.post('/children/:childId/reminder/send', async (req, res, next) => {
  try {
    const binding = await prisma.parentBinding.findFirst({
      where: { parentId: req.user.id, studentId: req.params.childId },
    })
    if (!binding) throw errors.forbidden('未绑定该孩子')
    const r = await prisma.studyReminder.findUnique({
      where: { parentId_childId: { parentId: req.user.id, childId: req.params.childId } },
    })
    if (!r || !r.enabled) throw new ApiError('REMINDER_DISABLED', 409, '该孩子的学习提醒未开启')
    const stats = await prisma.wrongEntry.aggregate({
      where: { userId: req.params.childId, mastery: { not: 'MASTERED' } },
      _count: true,
    })
    // 实际推送依赖短信/站内信通道，这里返回推送内容摘要
    ok(res, {
      sent: true,
      frequency: r.frequency,
      message: `【学习提醒】您的孩子还有 ${stats._count} 道错题待复习，请督促完成。`,
    })
  } catch (e) {
    next(e)
  }
})

module.exports = router
