// 工作台聚合（ENG-002 E10）：以页面卡片为边界
const express = require('express')
const prisma = require('../prisma')
const { ok } = require('../utils/response')

const router = express.Router()

function dayRange(date = new Date()) {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start, end }
}

// E10 GET /api/dashboard
router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id
    const { start, end } = dayRange()
    const weekAgo = new Date()
    weekAgo.setDate(weekAgo.getDate() - 7)

    const [totalEntries, masteredCount, reviewDue, weeklyNew, practiceTotal, practiceJudged, practiceCorrect, recentEntries, todayReviewLogs, subjectGroups] =
      await Promise.all([
        prisma.wrongEntry.count({ where: { userId } }),
        prisma.wrongEntry.count({ where: { userId, mastery: 'MASTERED' } }),
        prisma.wrongEntry.count({ where: { userId, mastery: { not: 'MASTERED' }, nextReviewAt: { lte: end } } }),
        prisma.wrongEntry.count({ where: { userId, createdAt: { gte: weekAgo } } }),
        prisma.practiceRecord.count({ where: { userId } }),
        prisma.practiceRecord.count({ where: { userId, judgedAt: { not: null } } }),
        prisma.practiceRecord.count({ where: { userId, isCorrect: true } }),
        prisma.wrongEntry.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, stem: true, subject: true, mastery: true, createdAt: true },
        }),
        prisma.reviewLog.count({ where: { userId, reviewedAt: { gte: start, lt: end } } }),
        prisma.wrongEntry.groupBy({ by: ['subject'], where: { userId }, _count: { _all: true } }),
      ])

    const stats = {
      totalEntries,
      weeklyNew,
      todayReviewCount: reviewDue,
      masteryRate: totalEntries ? Math.round((masteredCount / totalEntries) * 1000) / 10 : 0,
      practiceTotal,
      accuracy: practiceJudged ? Math.round((practiceCorrect / practiceJudged) * 1000) / 10 : 0,
    }

    const todayReview = {
      count: reviewDue,
      groups: subjectGroups
        .filter((g) => g.subject)
        .map((g) => ({ subject: g.subject, count: reviewDue && totalEntries ? Math.max(1, Math.round((g._count._all / totalEntries) * reviewDue)) : 0 })),
      progress: reviewDue + todayReviewLogs > 0 ? Math.round((todayReviewLogs / (reviewDue + todayReviewLogs)) * 1000) / 10 : 100,
    }

    const uploadMethods = [
      { key: 'CAPTURE', name: '拍照上传', enabled: true },
      { key: 'SCREENSHOT', name: '截图上传', enabled: true },
      { key: 'SHEET', name: '整卷 OCR', enabled: true },
      { key: 'MANUAL', name: '手动录入', enabled: true },
    ]

    ok(res, { stats, todayReview, recentEntries, uploadMethods })
  } catch (e) {
    next(e)
  }
})

module.exports = router
