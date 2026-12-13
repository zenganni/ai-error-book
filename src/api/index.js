/**
 * 真实后端 API 接口层（曾安妮模块联调）
 * 统一经 http.js 门面（底层 request.js 传输，支持 mock 降级），页面组件不直接操作 store/mock。
 */
import { http } from './http'

// ==================== 认证与账号（E01–E08） ====================
export const authApi = {
  register: (body) => http.post('/auth/register', body),
  login: (email, password) => http.post('/auth/callback/credentials', { email, password }),
  logout: () => http.post('/auth/signout'),
  session: () => http.get('/auth/session'),
}

export const userApi = {
  me: () => http.get('/users/me'),
  update: (patch) => http.patch('/users/me', patch),
  changePassword: (oldPassword, newPassword, confirmPassword) =>
    http.post('/users/me/password', { oldPassword, newPassword, confirmPassword }),
  forcePassword: (newPassword, confirmPassword) =>
    http.post('/users/me/force-password', { newPassword, confirmPassword }),
  changeEmail: (newEmail, password) => http.post('/users/me/email', { newEmail, password }),
}

// ==================== 错题本（E13–E16） ====================
export const notebookApi = {
  list: (params = {}) => http.get('/notebooks', params),
  create: (name, description) => http.post('/notebooks', { name, description }),
  rename: (id, name) => http.patch(`/notebooks/${id}`, { name }),
  update: (id, patch) => http.patch(`/notebooks/${id}`, patch),
  remove: (id) => http.delete(`/notebooks/${id}`),
}

// ==================== 错题（E17–E24） ====================
export const entryApi = {
  // 本内错题列表（全筛选）
  list: (notebookId, params = {}) => http.get(`/notebooks/${notebookId}/entries`, params),
  detail: (id) => http.get(`/entries/${id}`),
  create: (notebookId, body, idempotencyKey) =>
    http.post(`/notebooks/${notebookId}/entries`, body, { idempotencyKey }),
  update: (id, patch) => http.patch(`/entries/${id}`, patch),
  remove: (id) => http.delete(`/entries/${id}`),
  batchDelete: (body) => http.post('/entries/batch-delete', body),
  regenerate: (id, feature) => http.post(`/entries/${id}/regenerate`, { feature }),
}

// ==================== 标签（E26–E30） ====================
export const tagApi = {
  list: (params = {}) => http.get('/tags', params),
  create: (body) => http.post('/tags', body),
  update: (id, patch) => http.patch(`/tags/${id}`, patch),
  remove: (id) => http.delete(`/tags/${id}`),
  complete: (q) => http.get(`/tags/complete?q=${encodeURIComponent(q)}`),
}

// ==================== 复习（E37–E39） ====================
export const reviewApi = {
  today: () => http.get('/reviews/today'),
  apply: (entryId, result) => http.post(`/reviews/entries/${entryId}`, { result }),
  reset: (entryId) => http.post(`/reviews/entries/${entryId}`, { reset: true }),
  plan: (from, to) => http.get('/reviews/plan', { from, to }),
}

// ==================== 统计（E40–E44） ====================
export const statsApi = {
  overview: () => http.get('/stats/overview'),
  entriesTrend: (days = 30) => http.get(`/stats/entries/trend?days=${days}`),
  bySubject: () => http.get('/stats/entries/by-subject'),
  practiceByDifficulty: () => http.get('/stats/practice/by-difficulty'),
  activity: (from, to) => http.get('/stats/activity', { from, to }),
}

// ==================== 工作台聚合（E10） ====================
export const dashboardApi = {
  get: () => http.get('/dashboard'),
}

// ==================== 数据导入导出（E59–E64） ====================
export const dataApi = {
  createExport: (type, scope) => http.post('/exports', { type, scope }),
  listExports: (page = 1, pageSize = 20) => http.get(`/exports?page=${page}&pageSize=${pageSize}`),
  getExport: (id) => http.get(`/exports/${id}`),
  downloadExport: (id) => http.get(`/exports/${id}/download`),
  precheck: (importFileId) => http.post('/imports/precheck', { importFileId }),
  confirmImport: (importToken, mode) => http.post('/imports/confirm', { importToken, mode }),
}

// ==================== 元信息（E11–E12） ====================
export const metaApi = {
  health: () => http.get('/health'),
  version: () => http.get('/version'),
}

export default {
  authApi,
  userApi,
  notebookApi,
  entryApi,
  tagApi,
  reviewApi,
  statsApi,
  dashboardApi,
  dataApi,
  metaApi,
}
