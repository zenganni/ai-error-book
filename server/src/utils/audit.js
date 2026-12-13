// 审计日志写入（AuditLog，脱敏：严禁 password/passwordHash/apiKey/Authorization/Base64/堆栈）
const prisma = require('../prisma')

async function audit({ userId = null, action, targetType = null, targetId = null, level = 'INFO', message = '', req = null, detailMeta = null }) {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        targetType,
        targetId,
        level,
        message,
        ip: req ? (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || null) : null,
        userAgent: req ? req.headers['user-agent'] || null : null,
        detailMeta: detailMeta ? JSON.stringify(detailMeta) : null,
      },
    })
  } catch (e) {
    console.error('[audit] 写日志失败:', e.message)
  }
}

module.exports = { audit }
