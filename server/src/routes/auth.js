// 认证组路由（ENG-002 §3.2：E01–E04）
const express = require('express')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const rateLimit = require('express-rate-limit')
const config = require('../config')
const prisma = require('../prisma')
const ai = require('../services/ai')
const { ok, ApiError, errors } = require('../utils/response')
const { audit } = require('../utils/audit')
const tokenBlacklist = require('../utils/tokenBlacklist')
const { getCookie } = require('../middleware/auth')

const router = express.Router()

// Cookie 安全属性（需求行4）：httpOnly + SameSite=Lax 始终生效；Secure 仅生产 HTTPS。
const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  maxAge: 7 * 24 * 3600 * 1000,
  path: '/',
  ...(config.IS_PROD ? { secure: true } : {}),
}
// clearCookie 的属性需与种 Cookie 时一致（maxAge 除外），否则浏览器可能不清除
const CLEAR_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  ...(config.IS_PROD ? { secure: true } : {}),
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.name }, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES_IN })
}

// E02 登录限流：429 必附 Retry-After（§2.3）
const loginLimiter = rateLimit({
  windowMs: config.LOGIN_WINDOW_MS,
  max: config.LOGIN_MAX_ATTEMPTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const resetAt = req.rateLimit && req.rateLimit.resetTime ? req.rateLimit.resetTime : new Date(Date.now() + config.LOGIN_WINDOW_MS)
    res.set('Retry-After', String(Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000))))
    res.status(429).json({ code: 'COMMON_RATE_LIMITED', message: '尝试次数过多，请稍后重试' })
  },
})

// 公开：查询注册开关状态（供注册页判断是否展示注册入口）
router.get('/registration-status', async (req, res, next) => {
  try {
    ok(res, { open: await ai.registrationOpen() })
  } catch (e) {
    next(e)
  }
})

// E01 POST /api/auth/register —— 自助注册（受注册开关）
router.post('/register', async (req, res, next) => {
  try {
    const { email, password, confirmPassword, name, stage, enrollYear } = req.body || {}
    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      throw errors.validation('邮箱格式不正确', { field: 'email' })
    }
    if (!password || typeof password !== 'string') {
      throw errors.validation('缺少密码', { field: 'password' })
    }
    if (password.length < 6 || (confirmPassword !== undefined && confirmPassword !== null && password !== confirmPassword)) {
      throw new ApiError('AUTH_PASSWORD_POLICY', 422, '密码不足 6 位或两次输入不一致')
    }
    if (!(await ai.registrationOpen())) {
      throw new ApiError('AUTH_REGISTRATION_CLOSED', 403, '注册已关闭，请联系管理员')
    }

    const mail = email.trim().toLowerCase()
    const exists = await prisma.user.findUnique({ where: { email: mail } })
    if (exists) throw new ApiError('AUTH_EMAIL_DUPLICATE', 409, '该邮箱已被注册')

    const user = await prisma.user.create({
      data: {
        email: mail,
        passwordHash: await bcrypt.hash(password, 10),
        name: (name && String(name).trim()) || mail.split('@')[0],
        role: 'USER',
        stage: stage || null,
        enrollYear: enrollYear !== undefined && enrollYear !== null && enrollYear !== '' ? Number(enrollYear) : null,
      },
    })

    await audit({ userId: user.id, action: 'USER_REGISTER', targetType: 'user', targetId: user.id, message: '自助注册', req })
    ok(res, { id: user.id, email: user.email, name: user.name, role: user.role }, 201)
  } catch (e) {
    next(e)
  }
})

// E02 POST /api/auth/callback/credentials —— 账号密码登录（种 httpOnly Cookie）
router.post('/callback/credentials', loginLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {}
    if (!email || !password) throw errors.unauthorized('邮箱或密码错误')

    const user = await prisma.user.findUnique({ where: { email: String(email).trim().toLowerCase() } })
    const valid = user ? await bcrypt.compare(String(password), user.passwordHash) : false
    if (!user || !valid) throw errors.unauthorized('邮箱或密码错误')
    if (!user.isActive) throw new ApiError('AUTH_INACTIVE_USER', 401, '账户已被禁用')

    const token = signToken(user)
    res.cookie(config.COOKIE_NAME, token, COOKIE_OPTS)
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
    audit({ userId: user.id, action: 'USER_LOGIN', targetType: 'user', targetId: user.id, message: '登录成功', req })

    if (user.mustChangePassword) {
      // 临时密码首登：Cookie 已种，但必须先改密（428）
      return res.status(428).json({ code: 'AUTH_MUST_CHANGE_PASSWORD', message: '首次登录请先修改密码' })
    }
    ok(res, {
      ok: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        stage: user.stage,
        enrollYear: user.enrollYear,
        mustChangePassword: user.mustChangePassword,
      },
    })
  } catch (e) {
    next(e)
  }
})

// E03 POST /api/auth/signout —— 登出并清 Cookie
router.post('/signout', require('../middleware/auth').withAuth, (req, res) => {
  // 服务端凭证同步注销（BUG-LWW-20261017-01，P1 安全）：只清 Cookie 时，
  // 原 Cookie 与裸 Bearer 在 JWT 剩余有效期内仍可通过鉴权重放；
  // 登出时把当前凭证登记进黑名单，withAuth 此后一律 401。
  const expMs = req.authPayload && req.authPayload.exp ? req.authPayload.exp * 1000 : Date.now() + 24 * 3600 * 1000
  tokenBlacklist.revoke(req.authToken, expMs)
  res.clearCookie(config.COOKIE_NAME, CLEAR_COOKIE_OPTS)
  ok(res, { ok: true })
})

// E04 GET /api/auth/session —— 读取当前会话（公开，无会话返回 null）
router.get('/session', async (req, res, next) => {
  try {
    const token = getCookie(req, config.COOKIE_NAME)
    if (!token) return ok(res, { user: null, expires: null })
    let payload
    try {
      payload = jwt.verify(token, config.JWT_SECRET)
    } catch {
      return ok(res, { user: null, expires: null })
    }
    // 已登出凭证视为无会话（BUG-LWW-20261017-01）
    if (tokenBlacklist.isRevoked(token)) return ok(res, { user: null, expires: null })
    const user = await prisma.user.findUnique({ where: { id: payload.sub } })
    if (!user || !user.isActive) return ok(res, { user: null, expires: null })
    ok(res, {
      user: { id: user.id, name: user.name, email: user.email, role: user.role, stage: user.stage, enrollYear: user.enrollYear },
      expires: payload.exp ? new Date(payload.exp * 1000).toISOString() : null,
    })
  } catch (e) {
    next(e)
  }
})

module.exports = router
