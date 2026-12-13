// 学习提醒定时任务：每日/每周扫描 enabled 配置，待复习数≥threshold 则写 AuditLog 推送。
// 一期推送通道为 AuditLog，二期接 IM。
const prisma = require('../prisma')

let cron
try {
  cron = require('node-cron')
} catch (e) {
  console.warn('[reminderJob] node-cron 未安装，定时提醒未启用')
}

async function sendReminders(frequency) {
  const configs = await prisma.studyReminder.findMany({
    where: { enabled: true, frequency },
    include: { child: { select: { id: true, name: true } } }
  })
  let sent = 0
  for (const cfg of configs) {
    const pending = await prisma.wrongEntry.count({
      where: { userId: cfg.childId, mastery: { not: 'MASTERED' }, nextReviewAt: { lte: new Date() } }
    })
    if (pending >= cfg.threshold) {
      await prisma.auditLog.create({
        data: {
          userId: cfg.parentId,
          action: 'STUDY_REMINDER_SENT',
          targetType: 'STUDY_REMINDER',
          targetId: cfg.id,
          level: 'INFO',
          message: `【学习提醒】${cfg.child.name} 有 ${pending} 道错题待复习，请督促完成`
        }
      })
      sent += 1
    }
  }
  return sent
}

function start() {
  if (!cron) return
  // 每日 19:00（Asia/Shanghai）
  cron.schedule('0 19 * * *', () => sendReminders('daily').catch(console.error), { timezone: 'Asia/Shanghai' })
  // 每周日 19:00
  cron.schedule('0 19 * * 0', () => sendReminders('weekly').catch(console.error), { timezone: 'Asia/Shanghai' })
  console.log('[reminderJob] 定时提醒已注册（每日/周日 19:00 CST）')
}

module.exports = { start, sendReminders }
