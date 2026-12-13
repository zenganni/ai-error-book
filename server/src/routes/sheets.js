// 整卷 / OCR（ENG-002 §3.6：E45–E57）。AI 拆题/切片/单题分析均为 mock 实现。
const express = require('express')
const fs = require('fs')
const prisma = require('../prisma')
const ai = require('../services/ai')
const { ok, errors, parsePagination, listEnvelope } = require('../utils/response')
const { addDays, assertTagIds, setEntryTags } = require('../services/entryHelpers')

const router = express.Router()

async function getOwnedSession(userId, id) {
  const session = await prisma.sheetSession.findFirst({ where: { id, userId } })
  if (!session) throw errors.notFound('会话不存在')
  return session
}

async function getOwnedQuestion(userId, sessionId, qid) {
  const q = await prisma.sheetQuestion.findFirst({ where: { id: qid, sessionId, userId } })
  if (!q) throw errors.notFound('题目不存在')
  return q
}

function parseFrame(s) {
  if (typeof s === 'string' && s) {
    try { return JSON.parse(s) } catch { return s }
  }
  return s ?? null
}

function serializeQuestion(q) {
  return {
    ...q,
    questionFrame: parseFrame(q.questionFrame),
    handwritingFrame: parseFrame(q.handwritingFrame),
  }
}

/**
 * 会话放弃后回收页图：E09 建的图片行只被本会话的 SheetPage 引用，
 * 会话级联删除后既不挂错题也无页引用，留着就是孤儿（行 + 磁盘文件）。
 */
async function recycleSessionImages(userId, imageIds) {
  const ids = [...new Set((imageIds || []).filter(Boolean))]
  if (!ids.length) return
  const rows = await prisma.entryImage.findMany({
    where: { id: { in: ids }, userId, entryId: null, sheetPages: { none: {} } },
  })
  if (!rows.length) return
  await prisma.entryImage.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })
  for (const r of rows) {
    for (const p of [r.imagePath, r.originalSlicePath, r.maskedSlicePath]) {
      if (!p) continue
      try { fs.unlinkSync(p) } catch { /* 文件可能已不在，不影响行回收 */ }
    }
  }
}

// E45 POST /api/sheet-sessions
router.post('/', async (req, res, next) => {
  try {
    const { title, source } = req.body || {}
    if (!source || !['SHEET', 'OCR'].includes(source)) {
      throw errors.validation('source 取值不合法', { field: 'source', allowed: ['SHEET', 'OCR'] })
    }
    const session = await prisma.sheetSession.create({
      data: {
        userId: req.user.id,
        title: (title && String(title).trim()) || (source === 'SHEET' ? '整卷会话' : 'OCR 会话'),
        source,
      },
    })
    ok(res, session, 201)
  } catch (e) {
    next(e)
  }
})

// E46 GET /api/sheet-sessions
router.get('/', async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = { userId: req.user.id }
    if (req.query.status) where.status = String(req.query.status)
    const [rows, total] = await Promise.all([
      prisma.sheetSession.findMany({ where, orderBy: { createdAt: 'desc' }, skip: offset, take: pageSize }),
      prisma.sheetSession.count({ where }),
    ])
    ok(res, listEnvelope(rows, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E47 GET /api/sheet-sessions/{id} —— 恢复会话（含页与题）
router.get('/:id', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const [pages, questions] = await Promise.all([
      prisma.sheetPage.findMany({ where: { sessionId: session.id }, orderBy: { sortOrder: 'asc' } }),
      prisma.sheetQuestion.findMany({ where: { sessionId: session.id }, orderBy: { sortOrder: 'asc' } }),
    ])
    ok(res, {
      ...session,
      pages: pages.map((p) => ({ id: p.id, sortOrder: p.sortOrder, imagePath: p.imagePath, imageId: p.imageId })),
      questions: questions.map(serializeQuestion),
    })
  } catch (e) {
    next(e)
  }
})

// E48 PATCH /api/sheet-sessions/{id} —— 改名
router.patch('/:id', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const { title } = req.body || {}
    if (!title || !String(title).trim()) throw errors.validation('title 不能为空', { field: 'title' })
    const updated = await prisma.sheetSession.update({ where: { id: session.id }, data: { title: String(title).trim() } })
    ok(res, updated)
  } catch (e) {
    next(e)
  }
})

// E49 DELETE /api/sheet-sessions/{id} —— 放弃会话（级联删页与题，并回收页图）
router.delete('/:id', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const pages = await prisma.sheetPage.findMany({ where: { sessionId: session.id }, select: { imageId: true } })
    await prisma.sheetSession.delete({ where: { id: session.id } })
    await recycleSessionImages(req.user.id, pages.map((p) => p.imageId))
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// E50 POST /api/sheet-sessions/{id}/pages —— 多页上传（绑定 imageIds）
router.post('/:id/pages', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const { imageIds } = req.body || {}
    if (!Array.isArray(imageIds) || !imageIds.length) {
      throw errors.validation('imageIds 不能为空', { field: 'imageIds' })
    }
    const images = await prisma.entryImage.findMany({ where: { id: { in: imageIds }, userId: req.user.id } })
    if (images.length !== new Set(imageIds).size) throw errors.notFound('部分图片不存在')
    const ordered = [...new Set(imageIds)].map((id) => images.find((im) => im.id === id))

    const base = session.pageCount
    const pages = await prisma.$transaction(async (tx) => {
      const created = []
      for (let i = 0; i < ordered.length; i += 1) {
        const img = ordered[i]
        await tx.entryImage.update({ where: { id: img.id }, data: { kind: 'SHEET_PAGE' } })
        created.push(
          await tx.sheetPage.create({
            data: {
              sessionId: session.id,
              userId: req.user.id,
              imageId: img.id,
              sortOrder: base + i,
              imagePath: img.imagePath,
              sha256: img.sha256,
            },
          })
        )
      }
      await tx.sheetSession.update({ where: { id: session.id }, data: { pageCount: base + ordered.length } })
      return created
    })
    ok(res, { pages: pages.map((p) => ({ id: p.id, sortOrder: p.sortOrder, imagePath: p.imagePath })) }, 201)
  } catch (e) {
    next(e)
  }
})

// E51 PATCH /api/sheet-sessions/{id}/pages/reorder —— 页面排序
router.patch('/:id/pages/reorder', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const { pageIds } = req.body || {}
    if (!Array.isArray(pageIds) || !pageIds.length) {
      throw errors.validation('pageIds 不能为空', { field: 'pageIds' })
    }
    const owned = await prisma.sheetPage.count({ where: { id: { in: pageIds }, sessionId: session.id, userId: req.user.id } })
    if (owned !== pageIds.length) throw errors.validation('pageIds 含不属于本会话的页面')

    await prisma.$transaction(async (tx) => {
      // 两段式避开 uq_sheet_pages_session_order 唯一约束冲突
      for (let i = 0; i < pageIds.length; i += 1) {
        await tx.sheetPage.update({ where: { id: pageIds[i] }, data: { sortOrder: 10000 + i } })
      }
      for (let i = 0; i < pageIds.length; i += 1) {
        await tx.sheetPage.update({ where: { id: pageIds[i] }, data: { sortOrder: i } })
      }
    })
    const pages = await prisma.sheetPage.findMany({ where: { sessionId: session.id }, orderBy: { sortOrder: 'asc' } })
    ok(res, { pages: pages.map((p) => ({ id: p.id, sortOrder: p.sortOrder, imagePath: p.imagePath })) })
  } catch (e) {
    next(e)
  }
})

// E52 POST /api/sheet-sessions/{id}/analyze —— AI 拆题（mock：每页 1 题）
router.post('/:id/analyze', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const pages = await prisma.sheetPage.findMany({ where: { sessionId: session.id }, orderBy: { sortOrder: 'asc' } })
    if (!pages.length) throw errors.validation('请先上传页图', { field: 'imageIds' })

    await prisma.sheetQuestion.deleteMany({ where: { sessionId: session.id } })
    const questions = await prisma.$transaction(async (tx) => {
      const created = []
      for (const p of pages) {
        created.push(
          await tx.sheetQuestion.create({
            data: {
              sessionId: session.id,
              userId: req.user.id,
              sortOrder: p.sortOrder,
              status: 'PENDING',
              isSelected: true,
              // mock 题框：坐标按页面宽高归一到 0–1（前端 PaperCanvas 用百分比定位）
              questionFrame: JSON.stringify({ pageId: p.id, x: 0.07, y: 0.08, w: 0.86, h: 0.28 }),
              handwritingFrame: JSON.stringify({ pageId: p.id, x: 0.07, y: 0.4, w: 0.86, h: 0.16 }),
            },
          })
        )
      }
      await tx.sheetSession.update({
        where: { id: session.id },
        data: { status: 'SELECTING', questionCount: created.length },
      })
      return created
    })
    await ai.logAiCall({ userId: req.user.id, feature: 'SHEET', status: 'OK', latencyMs: 600 + pages.length * 120, promptTokens: pages.length * 400, completionTokens: pages.length * 60 })

    ok(res, {
      sessionId: session.id,
      status: 'SELECTING',
      questions: questions.map((q) => ({ id: q.id, sortOrder: q.sortOrder, questionFrame: parseFrame(q.questionFrame), stem: q.stem })),
    })
  } catch (e) {
    next(e)
  }
})

// E53 PATCH /api/sheet-sessions/{id}/questions/{qid} —— 改题框/手写框/勾选
router.patch('/:id/questions/:qid', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const q = await getOwnedQuestion(req.user.id, session.id, req.params.qid)
    const { questionFrame, handwritingFrame, isSelected } = req.body || {}
    const data = {}
    if (questionFrame !== undefined) data.questionFrame = typeof questionFrame === 'string' ? questionFrame : JSON.stringify(questionFrame)
    if (handwritingFrame !== undefined) data.handwritingFrame = typeof handwritingFrame === 'string' ? handwritingFrame : JSON.stringify(handwritingFrame)
    if (isSelected !== undefined) data.isSelected = !!isSelected
    const updated = await prisma.sheetQuestion.update({ where: { id: q.id }, data })
    ok(res, serializeQuestion(updated))
  } catch (e) {
    next(e)
  }
})

// E54 POST /api/sheet-sessions/{id}/questions/{qid}/slice —— 生成双切片（mock：直接引用页图）
router.post('/:id/questions/:qid/slice', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const q = await getOwnedQuestion(req.user.id, session.id, req.params.qid)
    const page = await prisma.sheetPage.findFirst({ where: { sessionId: session.id, sortOrder: q.sortOrder } })
    const imagePath = page ? page.imagePath : null
    const updated = await prisma.sheetQuestion.update({
      where: { id: q.id },
      data: { originalSlicePath: imagePath, maskedSlicePath: imagePath },
    })
    // mock：切片即页图路径（真实实现为按帧裁剪并落盘两份切片）
    ok(res, { originalSlicePath: updated.originalSlicePath, maskedSlicePath: updated.maskedSlicePath })
  } catch (e) {
    next(e)
  }
})

// E55 POST /api/sheet-sessions/{id}/questions/{qid}/analyze —— 单题分析（可重试）
router.post('/:id/questions/:qid/analyze', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const q = await getOwnedQuestion(req.user.id, session.id, req.params.qid)
    const base = await ai.regenerate({ userId: req.user.id, entry: { id: q.id }, feature: 'SHEET' })
    const updated = await prisma.sheetQuestion.update({
      where: { id: q.id },
      data: {
        status: 'OK',
        stem: base.stem,
        answer: base.answer,
        analysis: base.analysis,
        subject: base.subject,
        mastery: 'NEW',
      },
    })
    ok(res, {
      status: updated.status,
      stem: updated.stem,
      answer: updated.answer,
      analysis: updated.analysis,
      subject: updated.subject,
      mastery: updated.mastery,
    })
  } catch (e) {
    next(e)
  }
})

// E56 PATCH /api/sheet-sessions/{id}/questions/{qid}/verify —— 校对保存单题
// 注：tagIds 按契约接受，但 SheetQuestion 无标签存储位，统一在 E57 confirm 时以 defaultTags 落库。
router.patch('/:id/questions/:qid/verify', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const q = await getOwnedQuestion(req.user.id, session.id, req.params.qid)
    const { stem, answer, analysis, note, subject, mastery, isSelected } = req.body || {}
    const data = {}
    for (const [k, v] of Object.entries({ stem, answer, analysis, subject, mastery })) {
      if (v !== undefined) data[k] = v
    }
    if (data.mastery !== undefined && !['NEW', 'REVIEWING', 'MASTERED'].includes(data.mastery)) {
      throw errors.validation('mastery 取值不合法', { field: 'mastery' })
    }
    // note 无独立存储位，并入 answer 尾部备注（仅 mock 权宜）
    if (note !== undefined && note) data.answer = `${data.answer || q.answer || ''}${data.answer || q.answer ? '\n' : ''}备注：${note}`
    if (isSelected !== undefined) data.isSelected = !!isSelected
    // 人工校对后的题干即视为已识别（否则改完仍停在 PENDING，页面无法进入下一步）
    if (data.stem !== undefined && String(data.stem).trim()) data.status = 'OK'
    const updated = await prisma.sheetQuestion.update({ where: { id: q.id }, data })
    ok(res, serializeQuestion(updated))
  } catch (e) {
    next(e)
  }
})

// E57 POST /api/sheet-sessions/{id}/confirm —— 勾选批量入库
router.post('/:id/confirm', async (req, res, next) => {
  try {
    const session = await getOwnedSession(req.user.id, req.params.id)
    const { notebookId, questionIds, defaultTags } = req.body || {}
    if (!notebookId) throw errors.validation('缺少 notebookId', { field: 'notebookId' })
    if (!Array.isArray(questionIds) || !questionIds.length) {
      throw errors.validation('questionIds 不能为空', { field: 'questionIds' })
    }
    const nb = await prisma.notebook.findFirst({ where: { id: notebookId, userId: req.user.id } })
    if (!nb) throw errors.notFound('错题本不存在')
    const questions = await prisma.sheetQuestion.findMany({
      where: { id: { in: questionIds }, sessionId: session.id, userId: req.user.id },
    })
    if (questions.length !== questionIds.length) throw errors.notFound('部分题目不存在')
    const tagIds = await assertTagIds(prisma, req.user.id, defaultTags || [])

    const result = await prisma.$transaction(async (tx) => {
      const entryIds = []
      for (const q of questions) {
        const entry = await tx.wrongEntry.create({
          data: {
            userId: req.user.id,
            notebookId: nb.id,
            subject: q.subject || null,
            stem: q.stem || '（未识别题干）',
            answer: q.answer,
            analysis: q.analysis,
            source: 'SHEET',
            sourceMeta: JSON.stringify({ sheetSessionId: session.id, sheetQuestionId: q.id, sortOrder: q.sortOrder }),
            mastery: q.mastery || 'NEW',
            nextReviewAt: addDays(new Date(), 1),
          },
        })
        await setEntryTags(tx, req.user.id, entry.id, tagIds)
        await tx.sheetQuestion.update({ where: { id: q.id }, data: { entryId: entry.id } })
        entryIds.push(entry.id)
      }
      await tx.notebook.update({ where: { id: nb.id }, data: { entryCount: { increment: entryIds.length } } })
      await tx.sheetSession.update({
        where: { id: session.id },
        data: { confirmedCount: { increment: entryIds.length }, status: 'DONE', completedAt: new Date() },
      })
      return entryIds
    })
    ok(res, { created: result.length, entryIds: result }, 201)
  } catch (e) {
    next(e)
  }
})

module.exports = router
