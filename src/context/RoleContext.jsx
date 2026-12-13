import { createContext, useContext, useState, useCallback, useEffect } from 'react'
import store from '../store'
import request from '../api/request.js'

/**
 * 全局鉴权与角色上下文 AuthContext
 * - 优先调用真实后端登录（/api/auth/callback/credentials）获取 JWT（Bearer）
 * - 后端不可达时降级使用本地 mock 登录（账号体系见 store 种子）
 * - 速率限制：登录失败 3 次锁定 15 分钟（本地降级路径；后端自带 429 限流）
 * - 首登强制改密检测（mustChangePassword / 428）
 * - 视图角色切换 switchViewRole：仅影响前端展示，不改变后端权限
 * - 401 处理：request.js 广播 auth:unauthorized → 清空登录态，由路由守卫跳登录页
 */

export const ROLES = { STUDENT: 'student', TEACHER: 'teacher', ADMIN: 'admin', PARENT: 'parent' }

// 学段 → 各年级名称 + 最大年级数（用于逐年自动升级与超期判定）
const STAGE_GRADES = {
  PRIMARY: { names: ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'], max: 6 },
  JUNIOR: { names: ['初一', '初二', '初三'], max: 3 },
  SENIOR: { names: ['高一', '高二', '高三'], max: 3 },
  COLLEGE: { names: ['大一', '大二', '大三', '大四'], max: 4 },
}

/**
 * 根据学段(stage)与入学年份(enrollYear)计算当前年级。
 * 规则：grade = 当前年份 - 入学年份 + 1；超出学段最大年级时显示「已毕业」。
 * 示例：2025 年入学大学 → 2025 大一、2026 大二、2029 已毕业。
 */
export function computeGrade(stage, enrollYear) {
  if (!stage || !STAGE_GRADES[stage] || !enrollYear) return ''
  const cfg = STAGE_GRADES[stage]
  const grade = new Date().getFullYear() - Number(enrollYear) + 1
  if (grade < 1) return cfg.names[0]
  if (grade > cfg.max) return '已毕业'
  return cfg.names[grade - 1]
}

export const ROLE_META = {
  [ROLES.STUDENT]: { label: '学生端', badge: '', name: '林同学' },
  [ROLES.TEACHER]: { label: '教师端', badge: '教师', name: '陈老师' },
  [ROLES.ADMIN]: { label: '管理员端', badge: '管理员', name: '管理员' },
  [ROLES.PARENT]: { label: '家长端', badge: '家长', name: '家长' },
}

export const ROLE_HOME = {
  [ROLES.STUDENT]: '/student',
  [ROLES.TEACHER]: '/teacher',
  [ROLES.ADMIN]: '/admin',
  [ROLES.PARENT]: '/parent',
}

const STORAGE_KEY = 'ai-notebook-user'
const VIEW_ROLE_KEY = 'ai-notebook-view-role' // 前端视图角色（用于切换学生/教师/管理员演示）
const LOCK_DURATION = 15 * 60 * 1000 // 15 分钟锁定
const MAX_ATTEMPTS = 3

const AuthContext = createContext(null)

// 模拟 JWT 签发（UTF-8 安全的 Base64 编码，非真实加密，仅作演示）
function mockSignJwt(user) {
  const payload = { sub: user.id, username: user.username, role: user.role, name: user.name, exp: Date.now() + 7 * 24 * 3600 * 1000 }
  // UTF-8 → Base64，避免中文字符导致 btoa 报错
  const jsonStr = JSON.stringify(payload)
  const utf8Bytes = unescape(encodeURIComponent(jsonStr))
  return btoa(utf8Bytes)
}

function mockVerifyJwt(token) {
  try {
    const utf8Bytes = atob(token)
    const jsonStr = decodeURIComponent(escape(utf8Bytes))
    const payload = JSON.parse(jsonStr)
    if (payload.exp < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

// 标准 JWT（header.payload.signature）：base64url 解码 payload 段，校验 exp（单位秒）。
// 服务端签名有效性不在本地校验——后续请求由后端 401 兜底（见 request.js）。
function parseStandardJwt(token) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const jsonStr = decodeURIComponent(
      atob(b64).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''),
    )
    const payload = JSON.parse(jsonStr)
    if (payload.exp && payload.exp * 1000 < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

// 统一校验：标准 JWT 与本地 mock token（单段 base64）互不误判
function verifyStoredToken(token) {
  if (typeof token === 'string' && token.split('.').length === 3) return parseStandardJwt(token)
  return mockVerifyJwt(token)
}

// 后端角色 → 前端角色（后端仅 USER/ADMIN；教师为 USER 的视图约定，家长为 USER 的关联身份）
function backendToFrontendRole(backendRole, userEmail) {
  const explicit = { ADMIN: ROLES.ADMIN, TEACHER: ROLES.TEACHER, PARENT: ROLES.PARENT, STUDENT: ROLES.STUDENT }
  if (explicit[backendRole]) return explicit[backendRole]
  // 演示账号：教师邮箱 → 教师端，其余 USER → 学生端
  if (userEmail === 'teacher@example.com') return ROLES.TEACHER
  return ROLES.STUDENT
}

// 判断错误是否为基础设施/网络层故障（可降级 mock）；业务错误一律原样呈现
function isInfraError(e) {
  return !e || typeof e.status !== 'number' || [502, 503, 504].includes(e.status)
}

export function RoleProvider({ children }) {
  // 同步惰性初始化：首帧即从 localStorage 恢复登录态，避免深链接刷新时
  // RequireAuth 先以未登录态跳 /login、会话恢复后再被 RedirectIfAuthed 弹到角色首页
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (!saved) return null
      const { token, ...info } = JSON.parse(saved)
      // 首登强制改密中的会话（token 为空，仅靠 httpOnly Cookie）允许恢复
      if (!token && info.mustChangePassword) return info
      const payload = verifyStoredToken(token)
      if (payload) return info
      localStorage.removeItem(STORAGE_KEY)
    } catch (e) { /* ignore */ }
    return null
  })

  // 视图角色：用户可在个人中心切换（不改变后端权限）
  const [viewRole, setViewRole] = useState(() => {
    try {
      return localStorage.getItem(VIEW_ROLE_KEY) || null
    } catch {
      return null
    }
  })

  // 后端 401 广播（token 过期/失效/被禁用）→ 清除内存登录态，由路由守卫跳登录页
  useEffect(() => {
    const onUnauthorized = () => setUser(null)
    window.addEventListener('auth:unauthorized', onUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized)
  }, [])

  // 应用登录结果：写内存 + 本地持久化 + 重置视图角色
  const applyLogin = useCallback((userInfo) => {
    setUser(userInfo)
    setViewRole(userInfo.role)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(userInfo))
    localStorage.setItem(VIEW_ROLE_KEY, userInfo.role)
  }, [])

  const login = useCallback(async (username, password) => {
    username = username.trim()
    // 速率限制：检查锁定
    const lockKey = `lock_${username}`
    const lockedUntil = localStorage.getItem(lockKey)
    if (lockedUntil && Date.now() < Number(lockedUntil)) {
      const remain = Math.ceil((Number(lockedUntil) - Date.now()) / 60000)
      return { ok: false, message: `账号已锁定，请 ${remain} 分钟后再试` }
    }

    // 优先调用真实后端登录
    try {
      const resp = await request.post('/api/auth/callback/credentials', { email: username, password })
      if (resp && resp.ok && resp.token) {
        const u = resp.user || {}
        const role = backendToFrontendRole(u.role, u.email || username)
        applyLogin({
          id: u.id,
          username: u.email || username,
          email: u.email || username,
          name: u.name,
          role,
          backendRole: u.role || role,
          token: resp.token,
          mustChangePassword: !!u.mustChangePassword,
          stage: u.stage,
          enrollYear: u.enrollYear,
        })
        // 登录后立即用新会话重灌快照；否则页面会继续读登录前的本地种子数据
        store.hydrate({ force: true }).catch(() => {})
        store.resetLoginAttempts(username)
        localStorage.removeItem(lockKey)
        return { ok: true }
      }
      return { ok: false, message: (resp && resp.message) || '登录失败' }
    } catch (e) {
      // 428 首登强制改密：Cookie 已种，拉会话后进入强制改密流程
      if (e && e.code === 'AUTH_MUST_CHANGE_PASSWORD') {
        try {
          const session = await request.get('/api/auth/session')
          if (session && session.user) {
            const role = backendToFrontendRole(session.user.role, session.user.email)
            applyLogin({
              id: session.user.id,
              username: session.user.email,
              email: session.user.email,
              name: session.user.name,
              role,
              backendRole: session.user.role || role,
              token: null, // 仅凭 httpOnly Cookie 完成改密，改密后需重新登录
              mustChangePassword: true,
              stage: session.user.stage,
              enrollYear: session.user.enrollYear,
            })
            store.hydrate({ force: true }).catch(() => {})
            return { ok: true, mustChangePassword: true }
          }
        } catch (e2) { /* 落入下方错误返回 */ }
        return { ok: false, message: '首次登录请先修改密码' }
      }
      // 业务错误（401 密码错误 / 429 限流等）直接呈现，不做本地降级
      if (!isInfraError(e)) return { ok: false, message: e.message || '登录失败' }
      // 后端不可达 → 降级 mock 登录
    }

    const key = username.toLowerCase()
    const acc = store.getUserByUsername(username)
      || store.getUsers().find((u) => String(u.email || '').toLowerCase() === key)
    if (!acc || acc.password !== password) {
      const attempts = store.incLoginAttempts(username)
      if (attempts >= MAX_ATTEMPTS) {
        const until = Date.now() + LOCK_DURATION
        localStorage.setItem(lockKey, String(until))
        store.resetLoginAttempts(username)
        return { ok: false, message: '登录失败次数过多，账号已锁定 15 分钟' }
      }
      return { ok: false, message: `账号或密码错误（还剩 ${MAX_ATTEMPTS - attempts} 次）` }
    }

    if (acc.status === '停用') {
      return { ok: false, message: '账号已停用，请联系管理员' }
    }

    store.resetLoginAttempts(username)
    localStorage.removeItem(lockKey)
    store.updateUser(acc.id, { lastActive: new Date().toISOString().slice(0, 10) })

    const token = mockSignJwt(acc)
    applyLogin({
      id: acc.id,
      username: acc.username,
      email: acc.email,
      name: acc.name,
      role: acc.role,
      backendRole: acc.role,
      token,
      mustChangePassword: !!acc.firstLogin,
      stage: acc.stage,
      enrollYear: acc.enrollYear,
    })
    return { ok: true }
  }, [applyLogin])

  const logout = useCallback(() => {
    setUser(null)
    setViewRole(null)
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(VIEW_ROLE_KEY)
    // 清掉上一账号的服务端快照，避免换号登录后短暂读到他人的班级/作业
    store.resetSnapshot()
    // best-effort 通知后端清除会话 Cookie（E03 /api/auth/signout），失败不阻塞本地登出
    request.post('/api/auth/signout', {}).catch(() => {})
  }, [])

  const changePassword = useCallback(async (oldPwd, newPwd, confirmPwd) => {
    if (!user) return { ok: false, message: '未登录' }
    // 优先真实后端：凭旧密码改密（同时清除 mustChangePassword）
    try {
      await request.post('/api/users/me/password', {
        oldPassword: oldPwd,
        newPassword: newPwd,
        confirmPassword: confirmPwd ?? newPwd,
      })
      const updated = { ...user, mustChangePassword: false }
      setUser(updated)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
      return { ok: true }
    } catch (e) {
      // 网关/后端不可达（断网或 502/503/504）→ 降级 mock；业务错误（旧密码不正确等）直接返回
      if (!isInfraError(e)) return { ok: false, message: e.message }
    }

    const acc = store.getUserById(user.id)
    if (!acc || acc.password !== oldPwd) {
      return { ok: false, message: '原密码错误' }
    }
    store.updateUser(user.id, { password: newPwd, firstLogin: false })
    const updated = { ...user, mustChangePassword: false }
    setUser(updated)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    return { ok: true }
  }, [user])

  // 首登强制改密：无需原密码（E07 /api/users/me/force-password）
  const forcePassword = useCallback(async (newPwd, confirmPwd) => {
    if (!user) return { ok: false, message: '未登录' }
    try {
      await request.post('/api/users/me/force-password', {
        newPassword: newPwd,
        confirmPassword: confirmPwd ?? newPwd,
      })
    } catch (e) {
      if (!isInfraError(e)) return { ok: false, message: e.message || '改密失败' }
      // 后端不可达 → 本地 mock 账号改密
      const acc = store.getUserById(user.id)
      if (acc) store.updateUser(user.id, { password: newPwd, firstLogin: false })
    }
    const updated = { ...user, mustChangePassword: false }
    setUser(updated)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    return { ok: true }
  }, [user])

  // 视图角色切换（仅影响前端展示，不改变后端权限）
  const switchViewRole = useCallback((newRole) => {
    if (!user) return
    const real = user.backendRole || user.role
    // 管理员不可降级；普通用户不可切管理员
    if (real === ROLES.ADMIN && newRole !== ROLES.ADMIN) return
    if (real !== ROLES.ADMIN && newRole === ROLES.ADMIN) return
    setViewRole(newRole)
    localStorage.setItem(VIEW_ROLE_KEY, newRole)
  }, [user])

  // 更新当前用户资料（姓名/学段/入学年份等）：同步内存态与本地持久化，
  // 否则资料保存后顶栏/个人中心的姓名仍是旧值，需刷新页面才更新。
  const updateProfile = useCallback((patch) => {
    setUser((prev) => {
      if (!prev) return prev
      const updated = { ...prev, ...patch }
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)) } catch { /* ignore */ }
      return updated
    })
  }, [])

  // 对外暴露的当前角色 = 视图角色（优先）或用户真实角色
  const role = viewRole || user?.role || ROLES.STUDENT
  // 学生端徽章根据学段 + 入学年份动态计算（逐年自动升级），其余角色沿用静态徽章
  const baseMeta = ROLE_META[role]
  const meta = role === ROLES.STUDENT && user
    ? { ...baseMeta, badge: computeGrade(user.stage, user.enrollYear) || baseMeta.badge }
    : baseMeta
  const value = {
    user,
    isAuthenticated: !!user,
    login,
    logout,
    changePassword,
    forcePassword,
    switchViewRole,
    updateProfile,
    role,
    backendRole: user?.backendRole || user?.role,
    meta,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useRole() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useRole must be used within RoleProvider')
  return ctx
}

export { AuthContext }
