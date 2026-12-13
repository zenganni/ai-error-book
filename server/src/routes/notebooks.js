// 错题本路由（ENG-002 §3.3：E13–E18，E17/E18 为本内错题列表/新增）
const express = require('express')
const prisma = require('../prisma')
const { ok, errors, parsePagination, listEnvelope, ApiError } = require('../utils/response')
const idempotency = require('../utils/idempotency')
const { addDays, parseEntry, entryFullOut, assertTagIds, setEntryTags } = require('../services/entryHelpers')
const { inferGradeTerm } = require('../services/gradeTerm')

const router = express.Router()

const SORTS = { createdAt: 'createdAt', updatedAt: 'updatedAt', name: 'name', entryCount: 'entryCount' }
const ENTRY_SORTS = { createdAt: 'createdAt', updatedAt: 'updatedAt', mastery: 'mastery', subject: 'subject', nextReviewAt: 'nextReviewAt', reviewStage: 'reviewStage', errorStatus: 'errorStatus' }

async function getOwnedNotebook(userId, id) {
  const nb = await prisma.notebook.findFirst({ where: { id, userId } })
  if (!nb) throw errors.notFound('错题本不存在')
  return nb
}

// 名称规则（需求行16）：trim 后非空且 1–30 字符
function assertNotebookName(name) {
  if (!name || !String(name).trim()) throw errors.validation('name 不能为空', { field: 'name' })
  const trimmed = String(name).trim()
  if (trimmed.length > 30) throw errors.validation('名称长度需在 1–30 个字符之间', { field: 'name', max: 30 })
  return trimmed
}

// E13 GET /api/notebooks
router.get('/', async (req, res, next) => {
  try {
    const { page, pageSize, offset, sort, order } = parsePagination(req)
    const where = { userId: req.user.id }
    if (req.query.q) where.name = { contains: String(req.query.q) }
    const [rows, total] = await Promise.all([
      prisma.notebook.findMany({
        where,
        orderBy: { [SORTS[sort] || 'createdAt']: order },
        skip: offset,
        take: pageSize,
      }),
      prisma.notebook.count({ where }),
    ])
    ok(res, listEnvelope(rows, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E14 POST /api/notebooks
router.post('/', async (req, res, next) => {
  try {
    const { name, description, coverColor, subject } = req.body || {}
    const trimmed = assertNotebookName(name)
    const dup = await prisma.notebook.findFirst({ where: { userId: req.user.id, name: trimmed } })
    if (dup) throw new ApiError('NB_NAME_DUPLICATE', 409, '错题本名称重复')
    const nb = await prisma.notebook.create({
      data: {
        userId: req.user.id,
        name: trimmed,
        description: description || null,
        coverColor: coverColor || null,
        subject: subject || null,
      },
    })
    ok(res, nb, 201)
  } catch (e) {
    next(e)
  }
})

// E15 PATCH /api/notebooks/{id}
router.patch('/:id', async (req, res, next) => {
  try {
    const nb = await getOwnedNotebook(req.user.id, req.params.id)
    const { name, description, coverColor, subject } = req.body || {}
    const data = {}
    if (name !== undefined) {
      const trimmed = assertNotebookName(name)
      if (trimmed !== nb.name) {
        const dup = await prisma.notebook.findFirst({ where: { userId: req.user.id, name: trimmed } })
        if (dup) throw new ApiError('NB_NAME_DUPLICATE', 409, '错题本名称重复')
      }
      data.name = trimmed
    }
    if (description !== undefined) data.description = description
    if (coverColor !== undefined) data.coverColor = coverColor
    if (subject !== undefined) data.subject = subject
    const updated = await prisma.notebook.update({ where: { id: nb.id }, data })
    ok(res, updated)
  } catch (e) {
    next(e)
  }
})

// E16 DELETE /api/notebooks/{id}（本内非空 409）
router.delete('/:id', async (req, res, next) => {
  try {
    const nb = await getOwnedNotebook(req.user.id, req.params.id)
    const count = await prisma.wrongEntry.count({ where: { notebookId: nb.id } })
    if (count > 0) throw new ApiError('NB_NOT_EMPTY', 409, '错题本内仍有错题，不能删除')
    await prisma.notebook.delete({ where: { id: nb.id } })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// E17 GET /api/notebooks/{id}/entries —— 本内错题列表（全筛选）
router.get('/:id/entries', async (req, res, next) => {
  try {
    const nb = await getOwnedNotebook(req.user.id, req.params.id)
    const { page, pageSize, offset, sort, order } = parsePagination(req)
    const where = { userId: req.user.id, notebookId: nb.id }

    const q = req.query.q
    if (q) where.OR = [{ stem: { contains: String(q) } }, { note: { contains: String(q) } }, { analysis: { contains: String(q) } }]
    if (req.query.mastery) where.mastery = { in: String(req.query.mastery).split(',').filter(Boolean) }
    if (req.query.errorStatus) where.errorStatus = String(req.query.errorStatus)
    if (req.query.subject) where.subject = String(req.query.subject)
    if (req.query.gradeTerm) where.gradeTerm = String(req.query.gradeTerm)
    if (req.query.paperLevel) where.paperLevel = String(req.query.paperLevel)
    if (req.query.from || req.query.to) {
      where.createdAt = {}
      if (req.query.from) where.createdAt.gte = new Date(String(req.query.from))
      if (req.query.to) where.createdAt.lte = new Date(String(req.query.to))
    }
    if (req.query.tagIds) {
      const tagIds = String(req.query.tagIds).split(',').filter(Boolean)
      if (tagIds.length) {
        if (req.query.tagMode === 'AND') {
          where.AND = tagIds.map((tagId) => ({ tags: { some: { tagId } } }))
        } else {
          where.tags = { some: { tagId: { in: tagIds } } }
        }
      }
    }

    const orderByField = ENTRY_SORTS[sort] || 'createdAt'
    const [rows, total, breakdown] = await Promise.all([
      prisma.wrongEntry.findMany({
        where,
        include: { tags: { include: { tag: true } }, images: { orderBy: { sortOrder: 'asc' } } },
        orderBy: { [orderByField]: order },
        skip: offset,
        take: pageSize,
      }),
      prisma.wrongEntry.count({ where }),
      prisma.wrongEntry.groupBy({ by: ['mastery'], where: { userId: req.user.id, notebookId: nb.id }, _count: { _all: true } }),
    ])
    const statusBreakdown = { new: 0, reviewing: 0, mastered: 0 }
    for (const b of breakdown) {
      if (b.mastery === 'NEW') statusBreakdown.new = b._count._all
      else if (b.mastery === 'REVIEWING') statusBreakdown.reviewing = b._count._all
      else if (b.mastery === 'MASTERED') statusBreakdown.mastered = b._count._all
    }
    ok(res, { items: rows.map(entryFullOut), total, page, pageSize, statusBreakdown })
  } catch (e) {
    next(e)
  }
})

// E18 POST /api/notebooks/{id}/entries —— 新增错题（强制 Idempotency-Key，24h 去重）
router.post('/:id/entries', async (req, res, next) => {
  try {
    const idemKey = req.header('Idempotency-Key')
    if (!idemKey) throw errors.validation('缺少 Idempotency-Key 请求头', { field: 'Idempotency-Key' })
    const hit = idempotency.replay(req.user.id, idemKey)
    if (hit) return res.status(hit.status).json(hit.body)

    const nb = await getOwnedNotebook(req.user.id, req.params.id)
    const body = req.body || {}
    if (!body.stem || !String(body.stem).trim()) throw errors.validation('stem 不能为空', { field: 'stem' })
    const tagIds = await assertTagIds(prisma, req.user.id, body.tagIds)
    let gradeTerm = body.gradeTerm ?? null
    if (!gradeTerm) {
      const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { enrollYear: true } })
      gradeTerm = inferGradeTerm(user?.enrollYear)
    }

    const created = await prisma.$transaction(async (tx) => {
      const entry = await tx.wrongEntry.create({
        data: {
          userId: req.user.id,
          notebookId: nb.id,
          stem: String(body.stem).trim(),
          answer: body.answer ?? null,
          analysis: body.analysis ?? null,
          note: body.note ?? null,
          subject: body.subject ?? null,
          gradeTerm,
          paperLevel: body.paperLevel ?? null,
          errorStatus: body.errorStatus || 'UNKNOWN',
          mastery: body.mastery || 'NEW',
          source: body.source || 'MANUAL',
          sourceMeta: body.sourceMeta != null ? (typeof body.sourceMeta === 'string' ? body.sourceMeta : JSON.stringify(body.sourceMeta)) : null,
          // 新题次日进入复习队列；显式 MASTERED 视为已完成
          nextReviewAt: body.mastery === 'MASTERED' ? null : addDays(new Date(), 1),
          masteredAt: body.mastery === 'MASTERED' ? new Date() : null,
        },
      })
      await setEntryTags(tx, req.user.id, entry.id, tagIds)
      if (Array.isArray(body.imageIds) && body.imageIds.length) {
        await tx.entryImage.updateMany({
          where: { id: { in: body.imageIds }, userId: req.user.id },
          data: { entryId: entry.id },
        })
      }
      await tx.notebook.update({ where: { id: nb.id }, data: { entryCount: { increment: 1 } } })
      return entry
    })

    const respBody = parseEntry(created)
    idempotency.save(req.user.id, idemKey, 201, respBody)
    ok(res, respBody, 201)
  } catch (e) {
    next(e)
  }
})

module.exports = router
