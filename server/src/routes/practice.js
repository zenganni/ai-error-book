// 举一反三练习（ENG-002 §3.5：E32–E36）
const express = require('express')
const prisma = require('../prisma')
const ai = require('../services/ai')
const { ok, errors, parsePagination, listEnvelope } = require('../utils/response')

const router = express.Router()

const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'CHALLENGE']

// E32 POST /api/practice/generate —— 四档难度生成变式题
router.post('/generate', async (req, res, next) => {
  try {
    const { entryId, tagIds, difficulty, count, subject } = req.body || {}
    if (!difficulty || !DIFFICULTIES.includes(difficulty)) {
      throw errors.validation('difficulty 取值不合法', { field: 'difficulty', allowed: DIFFICULTIES })
    }
    // 缺省 count 默认 1；显式传入（含 0/负数/小数/非数字）必须为 1–10 整数，否则 422
    //（BUG-LWW-20261017-02：原先 `Number(count) || 1` 把 0 兜底成 1 直接 201）
    const n = count === undefined ? 1 : Number(count)
    if (!Number.isInteger(n) || n < 1 || n > 10) {
      throw errors.validation('count 取值不合法（1–10）', { field: 'count' })
    }

    // 选源错题：指定 entryId > tagIds 命中 > 随机一题
    let source = null
    if (entryId) {
      source = await prisma.wrongEntry.findFirst({ where: { id: entryId, userId: req.user.id } })
      if (!source) throw errors.notFound('错题不存在')
    } else {
      const where = { userId: req.user.id }
      if (Array.isArray(tagIds) && tagIds.length) where.tags = { some: { tagId: { in: tagIds } } }
      if (subject) where.subject = String(subject)
      source = await prisma.wrongEntry.findFirst({ where, orderBy: { createdAt: 'desc' } })
      if (!source) throw errors.validation('没有可用的错题，请先录入错题或调整筛选')
    }

    // 生成 n 条练习记录（mock AI，每条变式各不相同）
    const records = []
    for (let i = 0; i < n; i += 1) {
      const variant = await ai.generateVariant({ userId: req.user.id, entry: source, difficulty, fresh: true })
      const rec = await prisma.practiceRecord.create({
        data: {
          userId: req.user.id,
          entryId: source.id,
          subject: source.subject,
          difficulty,
          stem: variant.stem,
          referenceAnswer: variant.referenceAnswer,
        },
      })
      records.push(rec)
    }
    // 一次生成 n 条就返回 n 条：前端要拿每条 id 才能逐题作答/判分
    ok(res, {
      items: records.map((rec) => practiceOut(rec)),
      total: records.length,
      source: { entryId: source.id, subject: source.subject },
    }, 201)
  } catch (e) {
    next(e)
  }
})

/** E32/E35 共用的练习行出参（与 E35 select 列一致） */
function practiceOut(r) {
  return {
    id: r.id,
    entryId: r.entryId,
    subject: r.subject,
    difficulty: r.difficulty,
    stem: r.stem,
    referenceAnswer: r.referenceAnswer,
    userAnswer: r.userAnswer,
    result: r.result,
    isCorrect: r.isCorrect,
    judgeNote: r.judgeNote,
    answeredAt: r.answeredAt,
    judgedAt: r.judgedAt,
    createdAt: r.createdAt,
  }
}

// E35 GET /api/practice/records —— 练习历史分页
router.get('/records', async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = { userId: req.user.id }
    if (req.query.difficulty) where.difficulty = String(req.query.difficulty)
    if (req.query.from || req.query.to) {
      where.createdAt = {}
      if (req.query.from) where.createdAt.gte = new Date(String(req.query.from))
      if (req.query.to) where.createdAt.lte = new Date(String(req.query.to))
    }
    const [rows, total, judged, correct] = await Promise.all([
      prisma.practiceRecord.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: pageSize,
        select: {
          id: true,
          entryId: true,
          subject: true,
          difficulty: true,
          stem: true,
          userAnswer: true,
          referenceAnswer: true,
          judgeNote: true,
          result: true,
          isCorrect: true,
          answeredAt: true,
          judgedAt: true,
          // 未作答的记录没有 answeredAt，列表的「练习日期」只能用 createdAt
          createdAt: true,
        },
      }),
      prisma.practiceRecord.count({ where }),
      prisma.practiceRecord.count({ where: { ...where, judgedAt: { not: null } } }),
      prisma.practiceRecord.count({ where: { ...where, isCorrect: true } }),
    ])
    ok(res, { ...listEnvelope(rows, total, page, pageSize), accuracy: judged ? Math.round((correct / judged) * 1000) / 10 : 0 })
  } catch (e) {
    next(e)
  }
})

// E36 DELETE /api/practice/records —— 清空练习记录（仅清练习）
router.delete('/records', async (req, res, next) => {
  try {
    const r = await prisma.practiceRecord.deleteMany({ where: { userId: req.user.id } })
    ok(res, { deleted: r.count })
  } catch (e) {
    next(e)
  }
})

// E122 DELETE /api/practice/records/{id} —— 删除单条练习记录
router.delete('/records/:id', async (req, res, next) => {
  try {
    const rec = await getOwnedPractice(req.user.id, req.params.id)
    await prisma.practiceRecord.delete({ where: { id: rec.id } })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

async function getOwnedPractice(userId, id) {
  const rec = await prisma.practiceRecord.findFirst({ where: { id, userId } })
  if (!rec) throw errors.notFound('练习记录不存在')
  return rec
}

// E33 POST /api/practice/{id}/answer —— 提交作答
router.post('/:id/answer', async (req, res, next) => {
  try {
    const rec = await getOwnedPractice(req.user.id, req.params.id)
    const { userAnswer } = req.body || {}
    if (userAnswer === undefined || userAnswer === null || String(userAnswer).trim() === '') {
      throw errors.validation('userAnswer 不能为空', { field: 'userAnswer' })
    }
    const savedAt = new Date()
    const updated = await prisma.practiceRecord.update({
      where: { id: rec.id },
      data: { userAnswer: String(userAnswer), answeredAt: savedAt },
    })
    ok(res, practiceOut(updated))
  } catch (e) {
    next(e)
  }
})

// E34 POST /api/practice/{id}/judge —— 自判结果
router.post('/:id/judge', async (req, res, next) => {
  try {
    const rec = await getOwnedPractice(req.user.id, req.params.id)
    const { result, note } = req.body || {}
    if (!result || !['CORRECT', 'WRONG'].includes(result)) {
      throw errors.validation('result 取值不合法', { field: 'result', allowed: ['CORRECT', 'WRONG'] })
    }
    const judgedAt = new Date()
    const updated = await prisma.practiceRecord.update({
      where: { id: rec.id },
      data: { result, isCorrect: result === 'CORRECT', judgeNote: note || null, judgedAt },
    })
    ok(res, practiceOut(updated))
  } catch (e) {
    next(e)
  }
})

module.exports = router
