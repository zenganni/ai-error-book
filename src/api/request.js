/**
 * 请求封装层 request.js
 * 优先调用真实后端接口（fetch + Bearer Token）；
 * 若后端不可达且已注册 mock，则降级返回 mock 数据，保证开发不中断。
 *
 * 后端响应契约：
 *   成功（2xx）：直接返回业务数据（裸对象；列表为 {items,total,page,pageSize}）
 *   失败（非 2xx）：{ code, message, details? }
 */

const STORAGE_KEY = 'ai-notebook-user'
const MOCK_DELAY = 150

/** mock 数据注册表（key=接口路径） */
const mockRegistry = new Map()
/** 动态路径 mock（key 为正则，如 /^\/api\/entries\/[^/]+$/） */
const mockPatterns = []

/** 注册 mock 接口（后端不可达时降级使用）；key 可为 RegExp 以匹配动态路径 */
export function mock(url, data) {
  if (url instanceof RegExp) mockPatterns.push({ re: url, data })
  else mockRegistry.set(url, data)
}

/** 从 localStorage 读取 JWT */
function getToken() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed.token || null
  } catch {
    return null
  }
}

/**
 * 统一请求方法
 * @param {string} url - 接口路径（如 /api/classes）
 * @param {object} options - { method, body, headers, signal, raw }
 *   body 为 FormData 时按原始表单透传（不序列化、不设 Content-Type）；
 *   raw=true 时在 2xx 直接返回 Response（用于文件下载等场景）
 * @returns {Promise<any>} 后端业务数据
 * @throws {Error} 失败时抛出，err.code / err.message 可用
 */
async function request(url, options = {}) {
  const { method = 'GET', body, headers = {}, signal, raw = false } = options
  const token = getToken()

  const reqHeaders = { ...headers }
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  if (!isForm) reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json'
  if (token) reqHeaders['Authorization'] = `Bearer ${token}`

  try {
    const resp = await fetch(url, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? (isForm ? body : JSON.stringify(body)) : undefined,
      credentials: 'include',
      signal,
    })

    if (raw && resp.ok) return resp

    const text = await resp.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = text }

    if (resp.ok) return data

    // 401：当前持有凭证却被服务端拒绝（过期/失效/被禁用）→ 清除本地会话并广播
    if (resp.status === 401 && getToken()) {
      try { localStorage.removeItem(STORAGE_KEY) } catch { /* ignore */ }
      window.dispatchEvent(new CustomEvent('auth:unauthorized'))
    }

    // 业务错误：非 JSON 错误体（网关 HTML、反向代理纯文本）按状态码回落到统一错误码
    const STATUS_CODES = {
      400: 'COMMON_BAD_REQUEST',
      401: 'COMMON_UNAUTHORIZED',
      403: 'COMMON_FORBIDDEN',
      404: 'COMMON_NOT_FOUND',
      405: 'COMMON_METHOD_NOT_ALLOWED',
      409: 'COMMON_CONFLICT',
      413: 'COMMON_FILE_TOO_LARGE',
      422: 'COMMON_VALIDATION',
      429: 'COMMON_RATE_LIMITED',
      502: 'COMMON_UPSTREAM',
      507: 'COMMON_STORAGE_FULL',
    }
    const err = new Error((data && data.message) || `HTTP ${resp.status}`)
    err.code = (data && data.code) || STATUS_CODES[resp.status] || `HTTP_${resp.status}`
    err.status = resp.status
    err.details = data && data.details
    // 429 的冷却时间由服务端 Retry-After 下发，UI 直接转述给用户
    const retryAfter = Number(resp.headers.get('Retry-After'))
    if (Number.isFinite(retryAfter) && retryAfter > 0) err.retryAfterSeconds = retryAfter
    throw err
  } catch (e) {
    // 网关/基础设施错误（502/503/504，如后端进程不可达、重启中）按网络层故障处理
    const INFRA_STATUS = [502, 503, 504]
    const isInfraError = e && typeof e.status === 'number' && INFRA_STATUS.includes(e.status)
    // 其余 HTTP 业务错误（4xx 及真实 5xx）→ 原样抛出，由页面提示，禁止用 mock 掩盖真实故障
    if (e && typeof e.status === 'number' && !isInfraError) throw e
    // 仅网络层错误（连接失败/超时/网关不可用）→ 若有 mock 才降级（按路径匹配，忽略 query string）
    const [pathname, queryString] = url.split('?')
    const mockKey = pathname
    const mockOpts = { ...options, query: Object.fromEntries(new URLSearchParams(queryString || '')) }
    if (mockRegistry.has(mockKey)) {
      await new Promise((r) => setTimeout(r, MOCK_DELAY))
      const handler = mockRegistry.get(mockKey)
      return typeof handler === 'function' ? handler(mockOpts) : handler
    }
    const matched = mockPatterns.find((p) => p.re.test(mockKey))
    if (matched) {
      await new Promise((r) => setTimeout(r, MOCK_DELAY))
      return typeof matched.data === 'function' ? matched.data(mockOpts, mockKey) : matched.data
    }
    // 无 mock 可降级：把底层 fetch 的英文/平台错误统一成用户可读的网络故障
    const netErr = new Error('网络不可达，请检查后端服务')
    netErr.code = 'COMMON_UPSTREAM'
    netErr.status = 502
    netErr.cause = e
    throw netErr
  }
}

// 便捷方法（opts 可传 signal/headers 等）
request.get = (url, opts = {}) => request(url, { method: 'GET', ...opts })
request.post = (url, body, opts = {}) => request(url, { method: 'POST', body, ...opts })
request.put = (url, body, opts = {}) => request(url, { method: 'PUT', body, ...opts })
request.patch = (url, body, opts = {}) => request(url, { method: 'PATCH', body, ...opts })
request.delete = (url, opts = {}) => request(url, { method: 'DELETE', ...opts })

export default request
