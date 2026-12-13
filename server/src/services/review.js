// 复习推进算法（间隔重复）：intervals = [1,2,4,7,15,30] 天（艾宾浩斯）。
// CORRECT → stage+1；stage≥6 → MASTERED（masteredAt=now, nextReviewAt=null）。
// WRONG   → stage=0 / REVIEWING / 清 masteredAt / nextReviewAt=+1d。
// 每次追加 review_logs（previousStage/result/nextReviewAt/note）。
const prisma = require('../prisma')

const INTERVALS = [1, 2, 4, 7, 15, 30]

function addDays(date, days) {
  const d = new Date(date.getTime())
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

// E38 判定推进
async function applyReview(entry, result, note) {
  const now = new Date()
  let reviewStage
  let mastery
  let nextReviewAt
  let masteredAt = entry.masteredAt

  if (result === 'CORRECT') {
    reviewStage = entry.reviewStage + 1
    if (reviewStage >= INTERVALS.length) {
      mastery = 'MASTERED'
      masteredAt = now
      nextReviewAt = null
    } else {
      mastery = 'REVIEWING'
      nextReviewAt = addDays(now, INTERVALS[reviewStage - 1])
    }
  } else {
    reviewStage = 0
    mastery = 'REVIEWING'
    masteredAt = null
    nextReviewAt = addDays(now, INTERVALS[0])
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.wrongEntry.update({
      where: { id: entry.id },
      data: { reviewStage, mastery, nextReviewAt, masteredAt },
    })
    await tx.reviewLog.create({
      data: {
        userId: entry.userId,
        entryId: entry.id,
        reviewStage,
        previousStage: entry.reviewStage,
        result,
        nextReviewAt,
        note: note || null,
      },
    })
    return updated
  })
}

// 重置：stage=0 / NEW / 清 nextReviewAt 与 masteredAt。
// 注：result 取 'RESET'（ReviewResult 枚举仅 CORRECT|WRONG，此处为日志语义扩展，仅用于区分重置流水）
async function resetReview(entry, note) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.wrongEntry.update({
      where: { id: entry.id },
      data: { reviewStage: 0, mastery: 'NEW', nextReviewAt: null, masteredAt: null },
    })
    await tx.reviewLog.create({
      data: {
        userId: entry.userId,
        entryId: entry.id,
        reviewStage: 0,
        previousStage: entry.reviewStage,
        result: 'RESET',
        nextReviewAt: null,
        note: note || null,
      },
    })
    return updated
  })
}

// 手动调整排期（D28 复习计划改轮次 / 改下次复习日期）：不走算法，直接落库并记一条 MANUAL 日志。
// 入参由路由校验过：stage 为 0…INTERVALS.length 的整数，nextReviewAt 为 Date 或 null（取消排期）。
async function manualAdjust(entry, { stage, nextReviewAt, note }) {
  const data = {}
  if (stage !== undefined) {
    data.reviewStage = stage
    data.mastery = stage >= INTERVALS.length ? 'MASTERED' : 'REVIEWING'
    data.masteredAt = stage >= INTERVALS.length ? new Date() : null
    // 只调轮次没给日期时按该轮间隔补一次排期，避免出现「有轮次无下次」
    data.nextReviewAt = nextReviewAt === undefined && data.mastery !== 'MASTERED'
      ? addDays(new Date(), INTERVALS[Math.max(0, stage - 1)])
      : nextReviewAt
  } else {
    data.nextReviewAt = nextReviewAt
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.wrongEntry.update({ where: { id: entry.id }, data })
    await tx.reviewLog.create({
      data: {
        userId: entry.userId,
        entryId: entry.id,
        reviewStage: updated.reviewStage,
        previousStage: entry.reviewStage,
        result: 'MANUAL',
        nextReviewAt: updated.nextReviewAt,
        note: note || '手动调整复习计划',
      },
    })
    return updated
  })
}

module.exports = { INTERVALS, addDays, applyReview, resetReview, manualAdjust }
