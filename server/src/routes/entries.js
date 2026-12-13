// 错题路由（ENG-002 §3.3：E19–E24；E25 /api/analyze 独立文件）
const express = require('express')
const fs = require('fs')
const prisma = require('../prisma')
const ai = require('../services/ai')
const { ok, errors, parsePagination } = require('../utils/response')
const { parseEntry, entryFullOut, assertTagIds, setEntryTags, decrementTagsOnDelete } = require('../services/entryHelpers')
const { inferGradeTerm } = require('../services/gradeTerm')
const review = require('../services/review')

const router = express.Router()

async function getOwnedEntry(userId, id) {
  const entry = await prisma.wrongEntry.findFirst({ where: { id, userId } })
  if (!entry) throw errors.notFound('错题不存在')
  return entry
}

// E19 GET /api/entries/{id} —— 详情（含标签、图集、复习信息）
router.get('/:id', async (req, res, next) => {
  try {
    const entry = await prisma.wrongEntry.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: {
        tags: { include: { tag: true } },
        images: { orderBy: { sortOrder: 'asc' } },
      },
    })
    if (!entry) throw errors.notFound('错题不存在')
    ok(res, entryFullOut(entry))
  } catch (e) {
    next(e)
  }
})

// E20 PATCH /api/entries/{id}
router.patch('/:id', async (req, res, next) => {
  try {
    const entry = await getOwnedEntry(req.user.id, req.params.id)
    const body = req.body || {}
    const data = {}
    for (const f of ['stem', 'answer', 'analysis', 'note', 'subject', 'gradeTerm', 'paperLevel', 'errorStatus', 'mastery']) {
      if (body[f] !== undefined) data[f] = body[f]
    }
    if (data.stem !== undefined && !String(data.stem).trim()) throw errors.validation('stem 不能为空', { field: 'stem' })
    let tagIds = null
    if (body.tagIds !== undefined) tagIds = await assertTagIds(prisma, req.user.id, body.tagIds)
    // 图片替换（需求行31：图片可替换重裁）。仅当显式携带 imageIds 时生效，缺省不动现有图集。
    let imageIds = null
    if (body.imageIds !== undefined) {
      if (!Array.isArray(body.imageIds)) throw errors.validation('imageIds 必须为数组', { field: 'imageIds' })
      if (body.imageIds.length) {
        const owned = await prisma.entryImage.count({ where: { id: { in: body.imageIds }, userId: req.user.id } })
        if (owned !== new Set(body.imageIds).size) throw errors.validation('imageIds 含不存在的图片', { field: 'imageIds' })
      }
      imageIds = body.imageIds
    }

    // 修改掌握度时同步复习计划
    if (data.mastery === 'MASTERED') {
      data.reviewStage = review.INTERVALS.length
      data.masteredAt = new Date()
      data.nextReviewAt = null
    } else if (data.mastery && data.mastery !== 'MASTERED' && entry.mastery === 'MASTERED') {
      // 从已掌握降回复习中：重置复习阶段
      data.masteredAt = null
      data.reviewStage = 0
      data.nextReviewAt = review.addDays(new Date(), review.INTERVALS[0])
    }

    // gradeTerm 缺省时尝试推断
    if (data.gradeTerm === undefined && body.gradeTerm === undefined) {
      const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { enrollYear: true } })
      const inferred = inferGradeTerm(user?.enrollYear)
      if (inferred) data.gradeTerm = inferred
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.wrongEntry.update({ where: { id: entry.id }, data })
      if (tagIds) await setEntryTags(tx, req.user.id, entry.id, tagIds)
      if (imageIds) {
        // 替换语义：先解绑该题现有图片，再按提交顺序绑定新图集
        await tx.entryImage.updateMany({ where: { entryId: entry.id }, data: { entryId: null, sortOrder: 0 } })
        if (imageIds.length) {
          for (let i = 0; i < imageIds.length; i += 1) {
            await tx.entryImage.update({ where: { id: imageIds[i] }, data: { entryId: entry.id, sortOrder: i } })
          }
        }
      }
      return row
    })
    ok(res, parseEntry(updated))
  } catch (e) {
    next(e)
  }
})

// E22 POST /api/entries/batch-delete（须先于 /:id 注册）
router.post('/batch-delete', async (req, res, next) => {
  try {
    const { entryIds, filter } = req.body || {}
    let rows = []
    if (Array.isArray(entryIds) && entryIds.length) {
      rows = await prisma.wrongEntry.findMany({
        where: { id: { in: entryIds }, userId: req.user.id },
        select: { id: true, notebookId: true },
      })
    } else if (filter && typeof filter === 'object') {
      const where = { userId: req.user.id }
      if (filter.notebookId) where.notebookId = filter.notebookId
      if (filter.mastery) where.mastery = { in: String(filter.mastery).split(',').filter(Boolean) }
      if (filter.subject) where.subject = String(filter.subject)
      if (filter.errorStatus) where.errorStatus = String(filter.errorStatus)
      if (Array.isArray(filter.tagIds) && filter.tagIds.length) where.tags = { some: { tagId: { in: filter.tagIds } } }
      rows = await prisma.wrongEntry.findMany({ where, select: { id: true, notebookId: true } })
    } else {
      throw errors.validation('entryIds 与 filter 至少提供一个')
    }
    if (!rows.length) return ok(res, { deleted: 0 })

    const deleted = await prisma.$transaction(async (tx) => {
      for (const e of rows) await decrementTagsOnDelete(tx, e.id)
      const r = await tx.wrongEntry.deleteMany({ where: { id: { in: rows.map((e) => e.id) } } })
      const byNb = {}
      rows.forEach((e) => { byNb[e.notebookId] = (byNb[e.notebookId] || 0) + 1 })
      for (const [nbId, c] of Object.entries(byNb)) {
        await tx.notebook.update({ where: { id: nbId }, data: { entryCount: { decrement: c } } })
      }
      return r.count
    })
    ok(res, { deleted })
  } catch (e) {
    next(e)
  }
})

// E21 DELETE /api/entries/{id}
router.delete('/:id', async (req, res, next) => {
  try {
    const entry = await getOwnedEntry(req.user.id, req.params.id)
    await prisma.$transaction(async (tx) => {
      await decrementTagsOnDelete(tx, entry.id)
      await tx.wrongEntry.delete({ where: { id: entry.id } })
      await tx.notebook.update({ where: { id: entry.notebookId }, data: { entryCount: { decrement: 1 } } })
    })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// E23 POST /api/entries/{id}/regenerate —— AI 重解（不落库）
router.post('/:id/regenerate', async (req, res, next) => {
  try {
    const entry = await getOwnedEntry(req.user.id, req.params.id)
    const feature = (req.body && req.body.feature) || 'GENERAL'
    const result = await ai.regenerate({ userId: req.user.id, entry, feature })
    ok(res, result)
  } catch (e) {
    next(e)
  }
})

// E24 GET /api/entries/{id}/images/{imageId}/raw —— 原图鉴权读取
router.get('/:id/images/:imageId/raw', async (req, res, next) => {
  try {
    const entry = await getOwnedEntry(req.user.id, req.params.id)
    const img = await prisma.entryImage.findFirst({
      where: { id: req.params.imageId, userId: req.user.id, entryId: entry.id },
    })
    if (!img || !fs.existsSync(img.imagePath)) throw errors.notFound('图片不存在')
    res.sendFile(img.imagePath)
  } catch (e) {
    next(e)
  }
})

module.exports = router
