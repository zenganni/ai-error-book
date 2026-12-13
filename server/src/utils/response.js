// 统一响应契约（ENG-002 §2.2 / §2.4）
// 成功：裸业务数据；列表 { items, total, page, pageSize }；删除成功 204 无 body。
// 失败：{ code, message, details? }，code 取自 §2.4 错误码注册表，禁止裸字符串。

class ApiError extends Error {
  /**
   * @param {string} code 登记错误码（§2.4）
   * @param {number} http HTTP 状态码
   * @param {string} message
   * @param {*} [details]
   */
  constructor(code, http, message, details) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.http = http
    this.details = details
  }
}

// 错误码注册表（ENG-002 §2.4，本期 37 条）：code → HTTP 状态。
// §2.2 红线「禁止裸字符串」：新增错误码必须先登记到 design_data.py 的 ERRCODES，再同步到此表。
const ERROR_CODES = {
  COMMON_BAD_REQUEST: 400,
  COMMON_UNAUTHORIZED: 401,
  COMMON_FORBIDDEN: 403,
  COMMON_NOT_FOUND: 404,
  COMMON_METHOD_NOT_ALLOWED: 405,
  COMMON_FILE_TOO_LARGE: 413,
  COMMON_CONFLICT: 409,
  COMMON_VALIDATION: 422,
  COMMON_RATE_LIMITED: 429,
  COMMON_UPSTREAM: 502,
  AUTH_INACTIVE_USER: 401,
  AUTH_REGISTRATION_CLOSED: 403,
  AUTH_EMAIL_DUPLICATE: 409,
  AUTH_PASSWORD_POLICY: 422,
  AUTH_MUST_CHANGE_PASSWORD: 428,
  NB_NAME_DUPLICATE: 409,
  NB_NOT_EMPTY: 409,
  TAG_CYCLE: 422,
  TAG_SYSTEM_PROTECTED: 409,
  TAG_LIMIT_EXCEEDED: 422,
  AI_TIMEOUT: 504,
  AI_CONTENT_BLOCKED: 422,
  AI_SCHEMA_MISMATCH: 502,
  SHEET_LINK_EXPIRED: 502,
  DATA_VERSION_UNSUPPORTED: 422,
  // 协同域（V2.2 解冻追加）
  CLS_CODE_INVALID: 404,
  CLS_ALREADY_MEMBER: 409,
  CLS_ARCHIVED: 409,
  CLS_NOT_TEACHER: 403,
  ASG_NOT_MEMBER: 403,
  ASG_ALREADY_GRADED: 409,
  PAR_CODE_INVALID: 404,
  PAR_ALREADY_BOUND: 409,
  PAR_PENDING: 409,
  PAR_NOT_BOUND: 403,
  SUB_INVALID_IMAGE: 422,
  COMMON_STORAGE_FULL: 507,
}

/** 按注册表构造错误：HTTP 状态取自 §2.4，路由内不再手写状态码；未登记码直接崩给开发者 */
function errByCode(code, message, details) {
  const http = ERROR_CODES[code]
  if (!http) throw new Error(`未登记的错误码：${code}（请先入 ENG-002 §2.4 注册表）`)
  return new ApiError(code, http, message, details)
}

// 常用工厂（未覆盖的场景直接 errByCode(登记码, msg, details)）
const errors = {
  badRequest: (message = '参数格式错误', details) => new ApiError('COMMON_BAD_REQUEST', 400, message, details),
  unauthorized: (message = '未登录或会话失效') => new ApiError('COMMON_UNAUTHORIZED', 401, message),
  forbidden: (message = '已登录但权限不足') => new ApiError('COMMON_FORBIDDEN', 403, message),
  notFound: (message = '资源不存在') => new ApiError('COMMON_NOT_FOUND', 404, message),
  conflict: (message = '状态冲突', details) => new ApiError('COMMON_CONFLICT', 409, message, details),
  validation: (message = '参数校验失败', details) => new ApiError('COMMON_VALIDATION', 422, message, details),
  rateLimited: (message = '请求过于频繁') => new ApiError('COMMON_RATE_LIMITED', 429, message),
  upstream: (message = '上游服务不可用') => new ApiError('COMMON_UPSTREAM', 502, message),
}

// 成功：裸数据；status=204 时无 body
function ok(res, data, status = 200) {
  if (status === 204) return res.status(204).end()
  return res.status(status).json(data)
}

// 失败：统一信封（一般经 errorHandler，不在路由内直接用）
function fail(res, err) {
  return res
    .status(err.http || 500)
    .json({ code: err.code || 'COMMON_UPSTREAM', message: err.message, ...(err.details ? { details: err.details } : {}) })
}

// 分页解析：page 默认 1、pageSize 默认 20 上限 100（超出 422）、sort+order（asc/desc 默认 desc）
function parsePagination(req) {
  let page = parseInt(req.query.page, 10)
  let pageSize = parseInt(req.query.pageSize, 10)
  if (!Number.isFinite(page) || page < 1) page = 1
  if (!Number.isFinite(pageSize) || pageSize < 1) pageSize = 20
  if (pageSize > 100) {
    throw new ApiError('COMMON_VALIDATION', 422, 'pageSize 不能超过 100', { field: 'pageSize', limit: 100 })
  }
  const sort = typeof req.query.sort === 'string' && req.query.sort ? req.query.sort : undefined
  const order = req.query.order === 'asc' ? 'asc' : 'desc'
  return { page, pageSize, offset: (page - 1) * pageSize, sort, order }
}

// 列表统一外壳
function listEnvelope(items, total, page, pageSize) {
  return { items, total, page, pageSize }
}

module.exports = { ApiError, errors, ok, fail, parsePagination, listEnvelope, ERROR_CODES, errByCode }
