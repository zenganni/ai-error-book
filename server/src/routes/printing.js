// 打印数据组装（ENG-002 E58）：开关/缩放
const express = require('express')
const prisma = require('../prisma')
const { ok, errors } = require('../utils/response')

const router = express.Router()

// E58 POST /api/print/data
router.post('/data', async (req, res, next) => {
  try {
    const { notebookId, filter, includeAnswer = true, includeAnalysis = false, scale = 1 } = req.body || {}
    const s = Number(scale)
    if (!Number.isFinite(s) || s < 0.5 || s > 2) {
      throw errors.validation('scale 取值不合法（0.5–2）', { field: 'scale' })
    }

    const where = { userId: req.user.id }
    let notebook = null
    if (notebookId) {
      notebook = await prisma.notebook.findFirst({ where: { id: notebookId, userId: req.user.id } })
      if (!notebook) throw errors.notFound('错题本不存在')
      where.notebookId = notebookId
    } else if (filter && typeof filter === 'object') {
      if (filter.mastery) where.mastery = { in: String(filter.mastery).split(',').filter(Boolean) }
      if (filter.subject) where.subject = String(filter.subject)
      if (filter.mastery === undefined && filter.subject === undefined && filter.tagIds === undefined) {
        throw errors.validation('filter 内容为空', { field: 'filter' })
      }
      if (Array.isArray(filter.tagIds) && filter.tagIds.length) where.tags = { some: { tagId: { in: filter.tagIds } } }
    }

    const entries = await prisma.wrongEntry.findMany({ where, orderBy: { createdAt: 'asc' } })
    const questions = entries.map((e) => ({
      id: e.id,
      stem: e.stem,
      ...(includeAnswer ? { answer: e.answer } : {}),
      ...(includeAnalysis ? { analysis: e.analysis } : {}),
    }))

    // 版面估算：scale=1 时每页 8 题，缩放反比
    const perPage = Math.max(1, Math.round(8 / s))
    const pages = Math.ceil(questions.length / perPage)

    ok(res, {
      notebook: notebook ? { id: notebook.id, name: notebook.name } : null,
      filterCount: questions.length,
      pages,
      questions,
    })
  } catch (e) {
    next(e)
  }
})

module.exports = router
