import request, { mock } from './request.js'
import { adminTabs, adminStats, orgTree, maintainCards, integrations, webhookLogs, orgStats, orgClasses } from '../mock/admin'

/**
 * 管理员端 API —— 对齐真实后端契约（server/src/routes/admin.js）
 * 成功返回裸业务数据；列表为 { items, total, page, pageSize }。
 * 后端不可达时按同路径注册的 mock（相同契约形状）降级。
 */

const nowIso = () => new Date().toISOString()

// ---------- mock 降级数据（形状对齐后端契约）----------

const AI_FEATURES = ['GENERAL', 'SHEET', 'OCR', 'PRACTICE']

const mockAiItems = () => AI_FEATURES.map((feature, i) => ({
  feature,
  provider: ['Gemini', 'mock', 'mock', 'mock'][i],
  endpoint: i === 0 ? 'https://ai.example.com/v1' : 'https://mock.local/v1/chat',
  apiKeyMasked: i === 0 ? '********（已配置）' : null,
  model: i === 0 ? 'gemini-2.0-flash' : 'mock-model',
  timeout: 180,
  costLimit: null,
  isActive: i === 0,
}))

// GET /api/admin/ai-config → { items }；PATCH 同路径 { items } → 回显更新数组
mock('/api/admin/ai-config', (opts) => {
  if (opts.method === 'PATCH') {
    const items = (opts.body && opts.body.items) || []
    return items.map((it) => ({
      feature: it.feature,
      provider: it.provider ?? 'mock',
      endpoint: it.endpoint ?? '',
      apiKeyMasked: it.apiKey ? '********（已配置）' : null,
      model: it.model ?? 'mock-model',
      timeout: it.timeout ?? 180,
      costLimit: it.costLimit ?? null,
      isActive: it.isActive ?? true,
    }))
  }
  return { items: mockAiItems() }
})

// POST /api/admin/ai-config/test { feature } → { feature, results }
mock('/api/admin/ai-config/test', (opts) => ({
  feature: (opts.body && opts.body.feature) || 'GENERAL',
  results: [
    { provider: 'Gemini', ok: true, latencyMs: 320, error: null },
    { provider: 'OpenAI 兼容', ok: false, latencyMs: null, error: '模拟超时' },
    { provider: 'Azure OpenAI', ok: false, latencyMs: null, error: '模拟超时' },
  ],
}))

const mockUsers = [
  { id: 'mock-admin-1', name: '管理员', email: 'admin@example.com', role: 'ADMIN', isActive: true, lastLoginAt: nowIso(), createdAt: '2026-09-01T00:00:00.000Z' },
  { id: 'mock-user-1', name: '林同学', email: 'student@example.com', role: 'USER', isActive: true, lastLoginAt: nowIso(), createdAt: '2026-09-02T00:00:00.000Z' },
  { id: 'mock-user-2', name: '陈老师', email: 'teacher@example.com', role: 'TEACHER', isActive: true, lastLoginAt: '2026-10-09T01:00:00.000Z', createdAt: '2026-09-03T00:00:00.000Z' },
  { id: 'mock-user-3', name: '王同学', email: 'wang@example.com', role: 'USER', isActive: true, lastLoginAt: '2026-10-08T01:00:00.000Z', createdAt: '2026-09-04T00:00:00.000Z' },
  { id: 'mock-user-4', name: '张同学', email: 'zhang@example.com', role: 'USER', isActive: false, lastLoginAt: '2026-09-20T01:00:00.000Z', createdAt: '2026-09-05T00:00:00.000Z' },
]

// GET /api/admin/users → 列表信封
mock('/api/admin/users', (opts) => {
  const q = (opts.query && opts.query.q) || ''
  const items = q
    ? mockUsers.filter((u) => u.name.includes(q) || u.email.includes(q))
    : mockUsers
  return { items, total: items.length, page: 1, pageSize: 100 }
})

// PATCH /api/admin/users/:id/status { isActive }
mock(/^\/api\/admin\/users\/[^/]+\/status$/, (opts, path) => {
  const id = path.split('/')[4]
  const u = mockUsers.find((x) => x.id === id) || { id, name: id, email: '', role: 'USER' }
  return { id, name: u.name, email: u.email, role: u.role, isActive: !!(opts.body && opts.body.isActive) }
})

// DELETE /api/admin/users/:id（动态路由降级：无实体返回）
mock(/^\/api\/admin\/users\/[^/]+$/, () => null)

const mockLogs = [
  { id: 'mock-log-1', level: 'INFO', action: 'ENTRY_CREATE', message: '学生 林同学 录入新错题', userId: 'mock-user-1', createdAt: '2026-10-09T14:23:00.000Z' },
  { id: 'mock-log-2', level: 'WARN', action: 'AI_TIMEOUT', message: 'AI 服务调用超时，已自动重试', userId: null, createdAt: '2026-10-09T13:10:00.000Z' },
  { id: 'mock-log-3', level: 'INFO', action: 'ADMIN_LOGIN', message: '管理员登录系统', userId: 'mock-admin-1', createdAt: '2026-10-09T10:05:00.000Z' },
  { id: 'mock-log-4', level: 'INFO', action: 'BACKUP', message: '定时备份任务完成', userId: null, createdAt: '2026-10-09T02:00:00.000Z' },
]

// GET /api/admin/logs → 列表信封
mock('/api/admin/logs', (opts) => {
  const level = opts.query && opts.query.level
  const items = level ? mockLogs.filter((l) => l.level === String(level).toUpperCase()) : mockLogs
  return { items, total: items.length, page: 1, pageSize: 50 }
})

// GET/PATCH /api/admin/config/:key —— 注册开关等单键配置（新库无记录时后端返回 404，默认开放）
mock(/^\/api\/admin\/config\/[^/]+$/, (opts, path) => {
  const key = decodeURIComponent(path.split('/')[4])
  const defaults = { registration_open: 'true' }
  if (opts.method === 'PATCH') {
    const value = opts.body && opts.body.value !== undefined ? String(opts.body.value) : (defaults[key] ?? '')
    return { key, value, updatedAt: nowIso() }
  }
  if (!(key in defaults)) {
    const e = new Error('配置项不存在')
    e.status = 404
    throw e
  }
  return { key, value: defaults[key], updatedAt: nowIso() }
})

export const adminApi = {
  // ---- AI 配置 E65–E67 ----
  getAIConfig: () => request.get('/api/admin/ai-config'),
  updateAIConfig: (items) => request.patch('/api/admin/ai-config', { items }),
  testAIConfig: (feature = 'GENERAL') => request.post('/api/admin/ai-config/test', { feature }),

  // ---- 用户管理 E72–E74（无创建用户端点，账号通过注册/种子产生）----
  getUsers: (params = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, v) })
    if (!qs.has('pageSize')) qs.set('pageSize', 100)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request.get(`/api/admin/users${suffix}`)
  },
  setUserStatus: (id, isActive) => request.patch(`/api/admin/users/${id}/status`, { isActive }),
  deleteUser: (id) => request.delete(`/api/admin/users/${id}`),

  // ---- 审计日志 E75 ----
  getLogs: (params = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, v) })
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request.get(`/api/admin/logs${suffix}`)
  },

  // ---- 单键系统配置 E70/E71 ----
  getConfig: (key) => request.get(`/api/admin/config/${encodeURIComponent(key)}`),
  setConfig: (key, value) => request.patch(`/api/admin/config/${encodeURIComponent(key)}`, { value }),

  // ===================================================================
  // 以下为纯展示/演示壳页面保留的本地数据（不对应后端业务实体，
  // 不再发起虚假的 /api/admin/* HTTP 请求）；消费侧沿用 r.data 信封
  // ===================================================================
  getTabs: () => Promise.resolve({ data: adminTabs }),
  getStats: () => Promise.resolve({ data: adminStats }),
  getOrgTree: () => Promise.resolve({ data: orgTree }),
  getMaintainCards: () => Promise.resolve({ data: maintainCards }),
  getIntegrations: () => Promise.resolve({ data: integrations }),
  getWebhookLogs: () => Promise.resolve({ data: webhookLogs }),
  getOrgStats: () => Promise.resolve({ data: orgStats }),
  getOrgClasses: () => Promise.resolve({ data: orgClasses }),
}

export default adminApi
