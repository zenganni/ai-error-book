// 鉴权中间件（ENG-002 §2.3）：JWT Cookie 会话（aibook_token）或 Bearer 兼容。
// 本文件只有 withAuth / withAdmin 两个通用守卫；协同域守卫见 middleware/guards.js
// （withClassTeacher / withClassMember / withParentOf）。withSchoolAdmin 仍属二期（§6 未解冻）。
const jwt = require('jsonwebtoken')
const config = require('../config')
const prisma = require('../prisma')
const { ApiError } = require('../utils/response')
const tokenBlacklist = require('../utils/tokenBlacklist')

function getCookie(req, name) {
  const raw = req.headers.cookie
  if (!raw) return null
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    if (part.slice(0, idx).trim() === name) {
      try { return decodeURIComponent(part.slice(idx + 1).trim()) } catch { return part.slice(idx + 1).trim() }
    }
  }
  return null
}

// 首登强制改密期间（mustChangePassword=true）仅放行的端点：
// 读会话状态、两种改密、登出。其余业务请求一律 428（需求行10：不改密不可访问其他页面）。
const MUST_CHANGE_ALLOWLIST = [
  'GET /api/users/me',
  'POST /api/users/me/password',
  'POST /api/users/me/force-password',
  'POST /api/auth/signout',
]

async function withAuth(req, res, next) {
  try {
    let token = null
    const h = req.headers.authorization
    if (h && h.startsWith('Bearer ')) token = h.slice(7)
    else token = getCookie(req, config.COOKIE_NAME)
    if (!token) throw new ApiError('COMMON_UNAUTHORIZED', 401, '未登录或会话失效')

    let payload
    try {
      payload = jwt.verify(token, config.JWT_SECRET)
    } catch {
      throw new ApiError('COMMON_UNAUTHORIZED', 401, '登录已过期，请重新登录')
    }

    // 已登出凭证重放拦截（BUG-LWW-20261017-01）：signout 登记进黑名单的 token 一律 401
    if (tokenBlacklist.isRevoked(token)) {
      throw new ApiError('COMMON_UNAUTHORIZED', 401, '凭证已注销，请重新登录')
    }

    // 供下游（如 signout）取当前凭证做服务端注销
    req.authToken = token
    req.authPayload = payload

    const user = await prisma.user.findUnique({ where: { id: payload.sub } })
    if (!user || !user.isActive) {
      throw new ApiError('COMMON_UNAUTHORIZED', 401, '账户不存在或已被禁用')
    }
    req.user = {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      mustChangePassword: user.mustChangePassword,
    }

    if (user.mustChangePassword) {
      // 用 originalUrl 匹配，规避子路由 mount 后 req.path 被截断的差异
      const url = (req.originalUrl || '').split('?')[0]
      const allowed = MUST_CHANGE_ALLOWLIST.some((entry) => {
        const [method, pathname] = entry.split(' ')
        return req.method === method && url === pathname
      })
      if (!allowed) {
        throw new ApiError('AUTH_MUST_CHANGE_PASSWORD', 428, '首次登录请先修改密码')
      }
    }

    next()
  } catch (e) {
    next(e)
  }
}

function withAdmin(req, res, next) {
  if (!req.user) return next(new ApiError('COMMON_UNAUTHORIZED', 401, '未登录或会话失效'))
  if (req.user.role !== 'ADMIN') return next(new ApiError('COMMON_FORBIDDEN', 403, '需要管理员权限'))
  next()
}

module.exports = { withAuth, withAdmin, getCookie }
