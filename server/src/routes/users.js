// 账号组路由（ENG-002 §3.2：E05–E08）
const express = require('express')
const bcrypt = require('bcryptjs')
const prisma = require('../prisma')
const { ok, ApiError, errors } = require('../utils/response')

const router = express.Router()

const STAGES = ['PRIMARY', 'JUNIOR', 'SENIOR', 'COLLEGE']
const LANGS = ['ZH', 'EN']

function serialize(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    stage: user.stage,
    enrollYear: user.enrollYear,
    language: user.language,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
  }
}

// E05 GET /api/users/me —— 资料 + AI 服务状态 + appVersion
router.get('/me', async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } })
    if (!user) throw errors.notFound('用户不存在')
    const configs = await prisma.aiConfig.findMany({ orderBy: { feature: 'asc' } })
    const aiStatus = {
      available: configs.some((c) => c.isActive),
      features: configs.map((c) => ({ feature: c.feature, isActive: c.isActive, model: c.model })),
    }
    ok(res, { ...serialize(user), aiStatus, appVersion: require('../config').VERSION })
  } catch (e) {
    next(e)
  }
})

// E06 PATCH /api/users/me —— 修改资料
router.patch('/me', async (req, res, next) => {
  try {
    const { name, stage, enrollYear, language } = req.body || {}
    const data = {}
    if (name !== undefined) {
      if (!name || !String(name).trim()) throw errors.validation('name 不能为空', { field: 'name' })
      data.name = String(name).trim()
    }
    if (stage !== undefined) {
      if (stage !== null && !STAGES.includes(stage)) {
        throw errors.validation('stage 取值不合法', { field: 'stage', allowed: STAGES })
      }
      data.stage = stage
    }
    if (enrollYear !== undefined) {
      const y = Number(enrollYear)
      if (enrollYear !== null && (!Number.isInteger(y) || y < 1990 || y > 2100)) {
        throw errors.validation('enrollYear 不合法', { field: 'enrollYear' })
      }
      data.enrollYear = enrollYear === null ? null : y
    }
    if (language !== undefined) {
      if (!LANGS.includes(language)) throw errors.validation('language 取值不合法', { field: 'language', allowed: LANGS })
      data.language = language
    }
    const user = await prisma.user.update({ where: { id: req.user.id }, data })
    ok(res, serialize(user))
  } catch (e) {
    next(e)
  }
})

// 密码策略：≥6 位且两次一致
function assertPasswordPolicy(newPassword, confirmPassword) {
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
    throw new ApiError('AUTH_PASSWORD_POLICY', 422, '新密码不足 6 位')
  }
  if (confirmPassword !== undefined && confirmPassword !== null && newPassword !== confirmPassword) {
    throw new ApiError('AUTH_PASSWORD_POLICY', 422, '两次输入的密码不一致')
  }
}

// E07 POST /api/users/me/password —— 凭旧密码改密
router.post('/me/password', async (req, res, next) => {
  try {
    const { oldPassword, newPassword, confirmPassword } = req.body || {}
    assertPasswordPolicy(newPassword, confirmPassword)
    const user = await prisma.user.findUnique({ where: { id: req.user.id } })
    const valid = user ? await bcrypt.compare(String(oldPassword || ''), user.passwordHash) : false
    if (!valid) throw errors.unauthorized('旧密码不正确')
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), mustChangePassword: false },
    })
    ok(res, { ok: true })
  } catch (e) {
    next(e)
  }
})

// E08 POST /api/users/me/force-password —— 首登强制改密（清 mustChangePassword）
router.post('/me/force-password', async (req, res, next) => {
  try {
    const { newPassword, confirmPassword } = req.body || {}
    assertPasswordPolicy(newPassword, confirmPassword)
    const user = await prisma.user.findUnique({ where: { id: req.user.id } })
    if (!user || !user.mustChangePassword) {
      throw errors.forbidden('当前无需强制改密')
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), mustChangePassword: false },
    })
    ok(res, { ok: true })
  } catch (e) {
    next(e)
  }
})

// 换绑邮箱：需验证当前密码 + 新邮箱查重（大小写归一）
router.post('/me/email', async (req, res, next) => {
  try {
    const { newEmail, password } = req.body || {}
    if (!newEmail || typeof newEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      throw errors.validation('邮箱格式不正确', { field: 'newEmail' })
    }
    if (!password) throw errors.validation('请输入当前密码', { field: 'password' })

    const user = await prisma.user.findUnique({ where: { id: req.user.id } })
    const valid = user ? await bcrypt.compare(String(password), user.passwordHash) : false
    if (!valid) throw errors.unauthorized('当前密码不正确')

    const mail = newEmail.trim().toLowerCase()
    if (mail === user.email.toLowerCase()) {
      throw errors.validation('新邮箱与当前邮箱相同', { field: 'newEmail' })
    }
    const exists = await prisma.user.findUnique({ where: { email: mail } })
    if (exists) throw new ApiError('AUTH_EMAIL_DUPLICATE', 409, '该邮箱已被注册')

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { email: mail },
    })
    ok(res, serialize(updated))
  } catch (e) {
    next(e)
  }
})

module.exports = router
