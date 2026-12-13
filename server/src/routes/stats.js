// 统计（ENG-002 §3.5：E40–E44，日期分组用 JS 内存分桶）
const express = require('express')
const prisma = require('../prisma')
const { ok, errors } = require('../utils/response')

const router = express.Router()

const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'CHALLENGE']

function dateKey(d) {
  const x = new Date(d)
  const p = (n) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`
}

function addDays(date, n) {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

// E40 GET /api/stats/overview
router.get('/overview', async (req, res, next) => {
  try {
    const userId = req.user.id
    const weekAgo = addDays(new Date(), -7)
    const [totalEntries, mastered, weeklyNew, practiceJudged, practiceCorrect, tagCount, practiceTotal] = await Promise.all([
      prisma.wrongEntry.count({ where: { userId } }),
      prisma.wrongEntry.count({ where: { userId, mastery: 'MASTERED' } }),
      prisma.wrongEntry.count({ where: { userId, createdAt: { gte: weekAgo } } }),
      prisma.practiceRecord.count({ where: { userId, judgedAt: { not: null } } }),
      prisma.practiceRecord.count({ where: { userId, isCorrect: true } }),
      prisma.tag.count({ where: { userId } }),
      prisma.practiceRecord.count({ where: { userId } }),
    ])
    ok(res, {
      totalEntries,
      weeklyNew,
      masteryRate: totalEntries ? Math.round((mastered / totalEntries) * 1000) / 10 : 0,
      accuracy: practiceJudged ? Math.round((practiceCorrect / practiceJudged) * 1000) / 10 : 0,
      tagCount,
      practiceTotal,
    })
  } catch (e) {
    next(e)
  }
})

// E41 GET /api/stats/entries/trend —— 新增趋势（默认 30 天，零填充）
router.get('/entries/trend', async (req, res, next) => {
  try {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30))
    if (Number.isNaN(days)) throw errors.validation('days 不合法', { field: 'days' })
    const userId = req.user.id
    const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - (days - 1))
    const rows = await prisma.wrongEntry.findMany({
      where: { userId, createdAt: { gte: from } },
      select: { createdAt: true },
    })
    const buckets = new Map()
    for (let i = 0; i < days; i += 1) buckets.set(dateKey(addDays(from, i)), 0)
    rows.forEach((r) => {
      const k = dateKey(r.createdAt)
      if (buckets.has(k)) buckets.set(k, buckets.get(k) + 1)
    })
    ok(res, { items: [...buckets.entries()].map(([date, count]) => ({ date, count })) })
  } catch (e) {
    next(e)
  }
})

// E42 GET /api/stats/entries/by-subject —— 学科分布
router.get('/entries/by-subject', async (req, res, next) => {
  try {
    const groups = await prisma.wrongEntry.groupBy({
      by: ['subject'],
      where: { userId: req.user.id },
      _count: { _all: true },
      orderBy: { _count: { subject: 'desc' } },
    })
    ok(res, { items: groups.map((g) => ({ subject: g.subject || 'GENERAL', count: g._count._all })) })
  } catch (e) {
    next(e)
  }
})

// E43 GET /api/stats/practice/by-difficulty —— 四档难度正确率（零填充）
router.get('/practice/by-difficulty', async (req, res, next) => {
  try {
    const groups = await prisma.practiceRecord.groupBy({
      by: ['difficulty'],
      where: { userId: req.user.id, judgedAt: { not: null } },
      _count: { _all: true },
    })
    const correctGroups = await prisma.practiceRecord.groupBy({
      by: ['difficulty'],
      where: { userId: req.user.id, isCorrect: true },
      _count: { _all: true },
    })
    const correctMap = new Map(correctGroups.map((g) => [g.difficulty, g._count._all]))
    ok(res, {
      items: DIFFICULTIES.map((difficulty) => {
        const answered = groups.find((g) => g.difficulty === difficulty)?._count._all || 0
        const correct = correctMap.get(difficulty) || 0
        return { difficulty, answered, correct, accuracy: answered ? Math.round((correct / answered) * 1000) / 10 : 0 }
      }),
    })
  } catch (e) {
    next(e)
  }
})

// E44 GET /api/stats/activity —— 活跃日历（错题新增 + 复习 + 练习事件按天聚合）
router.get('/activity', async (req, res, next) => {
  try {
    let from = req.query.from ? new Date(String(req.query.from)) : addDays(new Date(), -90)
    let to = req.query.to ? new Date(String(req.query.to)) : new Date()
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      throw errors.validation('from/to 日期不合法', { field: 'from/to' })
    }
    // 限制区间最长 366 天，并使用分页参数校验器顺带限制（复用其 pageSize 逻辑不合适，这里手动限）
    if (to.getTime() - from.getTime() > 366 * 24 * 3600 * 1000) to = addDays(from, 366)
    to.setHours(23, 59, 59, 999)
    const userId = req.user.id

    const [entries, reviews, practices] = await Promise.all([
      prisma.wrongEntry.findMany({ where: { userId, createdAt: { gte: from, lte: to } }, select: { createdAt: true } }),
      prisma.reviewLog.findMany({ where: { userId, reviewedAt: { gte: from, lte: to } }, select: { reviewedAt: true } }),
      prisma.practiceRecord.findMany({ where: { userId, answeredAt: { gte: from, lte: to } }, select: { answeredAt: true } }),
    ])

    const buckets = new Map()
    for (let d = new Date(from); d <= to; d = addDays(d, 1)) buckets.set(dateKey(d), 0)
    const bump = (dt) => {
      const k = dateKey(dt)
      if (buckets.has(k)) buckets.set(k, buckets.get(k) + 1)
    }
    entries.forEach((r) => bump(r.createdAt))
    reviews.forEach((r) => bump(r.reviewedAt))
    practices.forEach((r) => bump(r.answeredAt))

    ok(res, { items: [...buckets.entries()].map(([date, count]) => ({ date, count })) })
  } catch (e) {
    next(e)
  }
})

module.exports = router
