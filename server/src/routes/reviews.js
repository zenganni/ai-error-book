// 复习（ENG-002 §3.5：E37–E39）
const express = require('express')
const prisma = require('../prisma')
const review = require('../services/review')
const { ok, errors } = require('../utils/response')

const router = express.Router()

function endOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + 1)
  return d
}

function dateKey(d) {
  const x = new Date(d)
  const p = (n) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`
}

// E37 GET /api/reviews/today —— 今日复习队列与进度
router.get('/today', async (req, res, next) => {
  try {
    const userId = req.user.id
    const end = endOfToday()
    const due = await prisma.wrongEntry.findMany({
      where: { userId, mastery: { not: 'MASTERED' }, nextReviewAt: { lte: end } },
      orderBy: { nextReviewAt: 'asc' },
      take: 100,
      select: { id: true, stem: true, reviewStage: true, nextReviewAt: true },
    })
    // 只算真判定：RESET / MANUAL 是排期操作，不算「今天复习完了一道」
    const JUDGED = ['CORRECT', 'WRONG']
    const todayDone = await prisma.reviewLog.count({
      where: { userId, result: { in: JUDGED }, reviewedAt: { gte: new Date(end.getTime() - 24 * 3600 * 1000), lt: end } },
    })

    // 最近一次判定结果
    const ids = due.map((e) => e.id)
    const logs = ids.length
      ? await prisma.reviewLog.findMany({
          where: { entryId: { in: ids }, result: { in: JUDGED } },
          orderBy: { reviewedAt: 'desc' },
          select: { entryId: true, result: true },
        })
      : []
    const lastResult = new Map()
    for (const l of logs) if (!lastResult.has(l.entryId)) lastResult.set(l.entryId, l.result)

    const todayCount = due.length
    const progress = todayCount + todayDone > 0 ? Math.round((todayDone / (todayCount + todayDone)) * 1000) / 10 : 100
    ok(res, {
      todayCount,
      todayDone,
      progress,
      items: due.map((e) => ({
        entryId: e.id,
        stem: e.stem,
        reviewStage: e.reviewStage,
        lastResult: lastResult.get(e.id) || null,
        nextReviewAt: e.nextReviewAt,
      })),
    })
  } catch (e) {
    next(e)
  }
})

// E38 POST /api/reviews/entries/{id} —— 复习判定推进 / 重置 / 手动调整排期
router.post('/entries/:id', async (req, res, next) => {
  try {
    const entry = await prisma.wrongEntry.findFirst({ where: { id: req.params.id, userId: req.user.id } })
    if (!entry) throw errors.notFound('错题不存在')
    const { result, reset = false, stage, nextReviewAt } = req.body || {}
    // 手动调整（D28 复习计划改轮次/改日期）：与判定互斥，直接落库并记一条手动日志
    if (!reset && stage === undefined && nextReviewAt === undefined
      && (!result || !['CORRECT', 'WRONG'].includes(result))) {
      throw errors.validation('result 取值不合法', { field: 'result', allowed: ['CORRECT', 'WRONG'] })
    }
    let updated
    if (reset) {
      updated = await review.resetReview(entry)
    } else if (stage !== undefined || nextReviewAt !== undefined) {
      const s = stage === undefined ? undefined : Number(stage)
      if (s !== undefined && (!Number.isInteger(s) || s < 0 || s > review.INTERVALS.length)) {
        throw errors.validation(`stage 取值应为 0…${review.INTERVALS.length}`, { field: 'stage' })
      }
      let t
      if (nextReviewAt !== undefined) {
        if (nextReviewAt === null) t = null
        else {
          t = new Date(nextReviewAt)
          if (Number.isNaN(t.getTime())) throw errors.validation('nextReviewAt 不是合法日期', { field: 'nextReviewAt' })
        }
      }
      if (s === undefined && t === undefined) throw errors.validation('stage / nextReviewAt 至少给一项', { field: 'stage/nextReviewAt' })
      updated = await review.manualAdjust(entry, { stage: s, nextReviewAt: t, note: (req.body || {}).note })
    } else {
      updated = await review.applyReview(entry, result)
    }
    ok(res, {
      entryId: updated.id,
      reviewStage: updated.reviewStage,
      mastery: updated.mastery,
      nextReviewAt: updated.nextReviewAt,
      masteredAt: updated.masteredAt,
    })
  } catch (e) {
    next(e)
  }
})

// E39 GET /api/reviews/plan —— 未来复习计划
router.get('/plan', async (req, res, next) => {
  try {
    const from = req.query.from ? new Date(String(req.query.from)) : new Date()
    const to = req.query.to ? new Date(String(req.query.to)) : new Date(Date.now() + 30 * 24 * 3600 * 1000)
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      throw errors.validation('from/to 日期不合法', { field: 'from/to' })
    }
    const rows = await prisma.wrongEntry.findMany({
      where: { userId: req.user.id, mastery: { not: 'MASTERED' }, nextReviewAt: { gte: from, lte: to } },
      select: { id: true, nextReviewAt: true },
      orderBy: { nextReviewAt: 'asc' },
    })
    const buckets = new Map()
    for (const r of rows) {
      const key = dateKey(r.nextReviewAt)
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(r.id)
    }
    ok(res, {
      items: [...buckets.entries()]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([date, entryIds]) => ({ date, count: entryIds.length, entryIds })),
    })
  } catch (e) {
    next(e)
  }
})

module.exports = router
