/**
 * 业务门面层 http.js（ENG-002 §7.5 接口面）
 * 对外暴露 lqr 风格的 { http, request, ApiError, ERROR_CODES, setSessionHooks }，
 * 底层统一转发到 request.js 传输层，因而具备：
 * - Bearer Token + httpOnly Cookie 双通道（credentials: 'include'）
 * - 后端不可达时按注册 mock 降级（开发不中断）
 * - 401 统一清除会话并广播 auth:unauthorized（RoleContext 监听跳登录页）
 *
 * 成功 → 2xx 裸业务数据（后端 ok() 不加信封）；失败 → ApiError { code, http, message, details }。
 */
import baseRequest from './request.js'

// 非 Vite 环境（node --test 直跑门面层）没有 import.meta.env，回落到同源 /api
const BASE = (((typeof import.meta.env !== 'undefined' ? import.meta.env : null)?.VITE_API_BASE) || '/api').replace(/\/$/, '')
const DEFAULT_TIMEOUT_MS = 15000

/** 后端 §2.4 错误码 → HTTP 状态（与服务端 ERROR_CODES 同表，用于测试断言与状态推导） */
export const ERROR_CODES = {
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

export class ApiError extends Error {
  constructor(code, http, message, details) {
    super(message || `请求失败（${code}）`)
    this.name = 'ApiError'
    this.code = code
    this.http = http
    this.status = http
    this.details = details
  }
}

/**
 * 会话级钩子由认证层注册，http 层不反向依赖路由或 Context：
 * onUnauthorized(401) / onMustChangePassword(428) / onRateLimited(429, retryAfter)
 * （401 同时由 request.js 全局广播 auth:unauthorized，双通道并存不冲突）
 */
const hooks = {}
export function setSessionHooks(next) {
  Object.assign(hooks, next)
}

function buildUrl(path, query) {
  const url = /^https?:/.test(path) ? path : `${BASE}${path.startsWith('/') ? path : `/${path}`}`
  if (!query) return url
  const usp = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue
    usp.set(k, Array.isArray(v) ? v.join(',') : String(v))
  }
  const qs = usp.toString()
  return qs ? `${url}?${qs}` : url
}

/**
 * @param {string} path 以 / 开头的端点路径（不含 /api 前缀）
 * @param {object} [options] { method, body, form, query, headers, idempotencyKey, timeout, raw, signal }
 * @returns 2xx 的裸业务数据；raw=true 时返回 Response
 */
export async function request(path, options = {}) {
  const {
    method = 'GET',
    body,
    form,
    query,
    headers = {},
    idempotencyKey,
    timeout = DEFAULT_TIMEOUT_MS,
    raw = false,
    signal,
  } = options

  const finalHeaders = { ...headers }
  if (idempotencyKey) finalHeaders['Idempotency-Key'] = idempotencyKey
  // timeout 与外部 signal 并存时外部 signal 优先
  const finalSignal = signal || (timeout ? AbortSignal.timeout(timeout) : undefined)

  try {
    return await baseRequest(buildUrl(path, query), {
      method,
      body: form !== undefined ? form : body,
      headers: finalHeaders,
      signal: finalSignal,
      raw,
    })
  } catch (e) {
    if (e instanceof ApiError) throw e
    // request.js 业务错误：err.code / err.status 已就绪；网络层错误（mock 未覆盖）无 status
    const status = typeof e?.status === 'number' ? e.status : 502
    const err = new ApiError(
      e?.code || (status === 404 ? 'COMMON_NOT_FOUND' : 'COMMON_UPSTREAM'),
      status,
      e?.message,
      e?.details,
    )
    if (e?.retryAfterSeconds) err.retryAfterSeconds = e.retryAfterSeconds
    if (status === 401) hooks.onUnauthorized?.(err)
    else if (status === 428) hooks.onMustChangePassword?.(err)
    else if (status === 429) hooks.onRateLimited?.(err)
    throw err
  }
}

export const http = {
  get: (path, query, options) => request(path, { ...options, method: 'GET', query }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  upload: (path, form, options) => request(path, { ...options, method: 'POST', form }),
}

export default http
