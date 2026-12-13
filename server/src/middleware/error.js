// 统一错误处理（ENG-002 §2.2/§2.4）：失败信封 { code, message, details? }。
// 脱敏：响应禁止出现 password/passwordHash/apiKey/完整堆栈（§2.3）。
const { ApiError } = require('../utils/response')

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err)

  if (err instanceof ApiError) {
    return res
      .status(err.http)
      .json({ code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) })
  }

  // multer 文件超限
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ code: 'COMMON_FILE_TOO_LARGE', message: '文件超过 20MB 限制' })
  }
  // JSON 请求体解析失败
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ code: 'COMMON_BAD_REQUEST', message: '请求体格式错误' })
  }
  // Prisma 已知错误映射
  if (err.code === 'P2002') {
    return res.status(409).json({ code: 'COMMON_CONFLICT', message: '资源已存在（唯一性冲突）' })
  }
  if (err.code === 'P2025') {
    return res.status(404).json({ code: 'COMMON_NOT_FOUND', message: '资源不存在' })
  }

  // 未预期错误：§2.4 未登记通用 500 码（登记缺口），暂用 COMMON_UPSTREAM 承载
  console.error('[UnhandledError]', err)
  return res.status(500).json({ code: 'COMMON_UPSTREAM', message: '服务器内部错误' })
}

function notFound(req, res) {
  res.status(404).json({ code: 'COMMON_NOT_FOUND', message: '接口不存在' })
}

module.exports = { errorHandler, notFound }
