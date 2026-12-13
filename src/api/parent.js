import request, { mock } from './request.js'

// 绑定码 mock（后端不可达时降级）：生成 6 位数字码，24h 有效
mock('/api/parents/bindcode', () => {
  const code = String(Math.floor(100000 + Math.random() * 900000))
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  return { code, expiresAt }
})

/**
 * 家长端 API（对接真实后端 /api/parents）
 */
export const parentApi = {
  // ---- 绑定 ----
  getBindings: () => request.get('/api/parents/bindings'),
  bindChild: (code, parentName) => request.post('/api/parents/bindings', { code, parentName }),
  unbind: (id) => request.delete(`/api/parents/bindings/${id}`),

  // ---- 绑定码（学生端生成，家长端凭码绑定）----
  generateBindCode: () => request.post('/api/parents/bindcode'),

  // ---- 孩子学习概览 ----
  getChildStats: (childId) => request.get(`/api/parents/children/${childId}/stats`),

  // ---- 学习提醒 ----
  getReminder: (childId) => request.get(`/api/parents/children/${childId}/reminder`),
  updateReminder: (childId, data) => request.patch(`/api/parents/children/${childId}/reminder`, data),
  sendReminder: (childId) => request.post(`/api/parents/children/${childId}/reminder/send`),
}

export default parentApi
