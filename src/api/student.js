import request, { mock } from './request.js'
import * as m from '../mock/student'

/**
 * 学生端 API —— 全部对齐真实后端契约（server/src/routes）
 * 成功返回裸业务数据；列表为 { items, total, page, pageSize }。
 * 后端不可达时按同路径注册的 mock（适配为相同契约形状）降级。
 */

// ---- 枚举映射（后端大写下划线 ↔ 页面中文）----
export const MASTERY_CN = { NEW: '新题', REVIEWING: '复习中', MASTERED: '已掌握' }
export const MASTERY_CODE = { 新题: 'NEW', 复习中: 'REVIEWING', 已掌握: 'MASTERED' }
export const ERROR_TYPE_CN = {
  CONCEPT: '概念错误', CALCULATION: '计算错误', READING: '审题错误',
  MEMORY: '记忆错误', METHOD: '方法错误', CARELESS: '粗心错误', UNKNOWN: '未知',
}
export const SUBJECT_CN = {
  MATH: '数学', ENGLISH: '英语', CHINESE: '语文', PHYSICS: '物理',
  CHEMISTRY: '化学', BIOLOGY: '生物', HISTORY: '历史', GEOGRAPHY: '地理',
  POLITICS: '政治', GENERAL: '综合',
}

export const masteryLabel = (code) => MASTERY_CN[code] || code || '新题'
export const subjectLabel = (code) => SUBJECT_CN[code] || code || '综合'

const nowIso = () => new Date().toISOString()

// ---------- mock 降级数据（形状对齐后端契约）----------

// GET /api/dashboard
mock('/api/dashboard', () => ({
  stats: {
    totalEntries: 128, weeklyNew: 12, todayReviewCount: 8,
    masteryRate: 62.5, practiceTotal: 96, accuracy: 75,
  },
  todayReview: {
    count: 8,
    groups: [{ subject: 'MATH', count: 5 }, { subject: 'ENGLISH', count: 3 }],
    progress: 33.3,
  },
  recentEntries: [
    { id: 'mock-1', stem: m.recentQuestions[0].title, subject: 'MATH', mastery: 'REVIEWING', createdAt: nowIso() },
  ],
  uploadMethods: [
    { key: 'CAPTURE', name: '拍照上传', enabled: true },
    { key: 'SCREENSHOT', name: '截图上传', enabled: true },
    { key: 'SHEET', name: '整卷 OCR', enabled: true },
    { key: 'MANUAL', name: '手动录入', enabled: true },
  ],
}))

// GET /api/notebooks
mock('/api/notebooks', () => ({
  items: m.notebooks.map((n) => ({
    id: String(n.id), name: n.name, description: n.desc, coverColor: null,
    subject: null, entryCount: n.count, createdAt: '2026-09-23T00:00:00.000Z',
  })),
  total: m.notebooks.length, page: 1, pageSize: 20,
}))

const mockEntryRow = (q, notebookId = '1') => ({
  id: String(q.id),
  notebookId: String(notebookId),
  stem: q.title,
  answer: m.questionDetail.answer,
  analysis: m.questionDetail.analysis,
  note: m.questionDetail.note,
  subject: 'MATH',
  gradeTerm: '高一上',
  paperLevel: 'A 卷',
  errorStatus: 'WRONG',
  mastery: MASTERY_CODE[q.status] || 'NEW',
  source: 'CAPTURE',
  sourceMeta: null,
  reviewStage: q.status === '已掌握' ? 4 : 1,
  nextReviewAt: '2026-10-07T00:00:00.000Z',
  masteredAt: q.status === '已掌握' ? nowIso() : null,
  createdAt: '2026-10-06T00:00:00.000Z',
  updatedAt: nowIso(),
  tags: [{ id: 'mock-tag-1', name: '二次函数' }, { id: 'mock-tag-2', name: '最值' }],
  images: [],
})

// GET /api/notebooks/:id/entries（列表）；POST 同路径（新建错题，幂等）
mock(/^\/api\/notebooks\/[^/]+\/entries$/, (opts, path) => {
  const notebookId = path.split('/')[3]
  if (opts.method === 'POST') {
    const body = opts.body || {}
    return {
      id: `mock-entry-${Date.now()}`,
      notebookId,
      stem: body.stem || '',
      answer: body.answer || null,
      analysis: body.analysis || null,
      note: body.note || null,
      subject: body.subject || 'GENERAL',
      gradeTerm: body.gradeTerm || null,
      paperLevel: body.paperLevel || null,
      errorStatus: body.errorStatus || 'UNKNOWN',
      mastery: body.mastery || 'NEW',
      source: body.source || 'MANUAL',
      sourceMeta: body.sourceMeta || null,
      reviewStage: 0,
      nextReviewAt: nowIso(),
      masteredAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      tags: [],
      images: [],
    }
  }
  const items = m.questionList.map((q) => mockEntryRow(q, notebookId))
  return {
    items,
    total: items.length,
    page: 1,
    pageSize: 20,
    statusBreakdown: { new: 1, reviewing: 1, mastered: 1 },
  }
})

// POST /api/entries/:id/regenerate —— AI 重解（不落库）
mock(/^\/api\/entries\/[^/]+\/regenerate$/, () => ({
  answer: m.questionDetail.answer,
  analysis: `${m.questionDetail.analysis}\n\n【重新生成】结合图象与已知条件，先确定关键节点，再逐步推导，注意检验边界情况。`,
  tagsSuggested: ['二次函数', '最值'],
  provider: 'mock',
}))

// PATCH /api/entries/:id —— 更新后回显整行（与下方 GET 共用同一路由，按方法分支）
// GET /api/entries/:id
mock(/^\/api\/entries\/[^/]+$/, (opts) => {
  if (opts.method === 'PATCH') return { ...mockEntryRow(m.questionList[0]), ...(opts.body || {}) }
  return {
    ...mockEntryRow(m.questionList[0]),
    tags: [
      { id: 'mock-tag-1', name: '二次函数', scope: 'CUSTOM', subject: 'MATH' },
      { id: 'mock-tag-2', name: '最值', scope: 'CUSTOM', subject: 'MATH' },
    ],
    images: [],
    info: { reviewStage: 1, nextReviewAt: '2026-10-07T00:00:00.000Z', masteredAt: null },
  }
})

// GET /api/tags —— 知识点标签树
mock('/api/tags', () => {
  const leaf = (id, name) => ({ id, parentId: 'mock-fn', name, scope: 'SYSTEM', subject: 'MATH', entryCount: 0, children: [] })
  const items = [{
    id: 'mock-math', parentId: null, name: '数学', scope: 'SYSTEM', subject: 'MATH', entryCount: 0,
    children: [{
      id: 'mock-fn', parentId: 'mock-math', name: '函数', scope: 'SYSTEM', subject: 'MATH', entryCount: 0,
      children: [
        leaf('mock-tag-1', '二次函数'),
        leaf('mock-tag-2', '最值'),
        leaf('mock-tag-3', '图象与性质'),
        leaf('mock-tag-4', '区间最值'),
        leaf('mock-tag-5', '函数单调性'),
        leaf('mock-tag-6', '奇偶性'),
      ],
    }],
  }]
  return { items, total: 8 }
})

// GET /api/reviews/today
mock('/api/reviews/today', () => ({
  todayCount: m.reviewQueue.todayCount,
  todayDone: m.reviewQueue.todayDone,
  progress: m.reviewQueue.progress,
  items: [
    { entryId: 'mock-1', stem: '二次函数的区间最小值', reviewStage: 2, lastResult: 'CORRECT', nextReviewAt: nowIso() },
    { entryId: 'mock-2', stem: '函数图象的平移与对称', reviewStage: 1, lastResult: 'WRONG', nextReviewAt: nowIso() },
  ],
}))

// GET /api/practice/records
mock('/api/practice/records', () => ({
  items: m.practiceHistory.records.map((r, i) => ({
    id: `mock-pr-${i}`,
    subject: 'MATH',
    difficulty: { 简单: 'EASY', 适中: 'MEDIUM', 困难: 'HARD', 挑战: 'CHALLENGE' }[r.difficulty] || 'MEDIUM',
    result: r.result === '正确' ? 'CORRECT' : 'WRONG',
    answeredAt: nowIso(),
    judgedAt: nowIso(),
    topic: r.topic,
  })),
  total: m.practiceHistory.total,
  page: 1,
  pageSize: 20,
  accuracy: 75,
}))

// GET /api/stats/*
mock('/api/stats/overview', () => ({
  totalEntries: 128, weeklyNew: 12, masteryRate: 62.5, accuracy: 75,
  tagCount: 18, practiceTotal: 96,
}))
mock('/api/stats/entries/trend', () => ({
  items: m.statsData.weeklyTrend.map((count, i) => ({ date: `2026-10-${10 + i}`, count })),
}))
mock('/api/stats/entries/by-subject', () => ({
  items: m.statsData.subjectDist.map((s) => ({ subject: s.name === '数学' ? 'MATH' : s.name === '英语' ? 'ENGLISH' : s.name === '物理' ? 'PHYSICS' : 'GENERAL', count: s.value })),
}))
mock('/api/stats/practice/by-difficulty', () => ({
  items: m.statsData.difficultyAccuracy.map((d) => ({
    difficulty: { 简单: 'EASY', 适中: 'MEDIUM', 困难: 'HARD', 挑战: 'CHALLENGE' }[d.level] || 'MEDIUM',
    answered: 10, correct: Math.round(10 * parseFloat(d.rate) / 100), accuracy: parseFloat(d.rate),
  })),
}))
mock('/api/stats/activity', () => ({ items: [{ date: '2026-10-16', count: 6 }] }))

// GET /api/exports —— 备份列表
mock('/api/exports', () => ({
  items: [{ id: 'mock-exp-1', fileName: m.dataBackup.recentExport, createdAt: nowIso(), size: 12800 }],
  total: 1, page: 1, pageSize: 20,
}))

// ---------- API 方法 ----------
export const studentApi = {
  // ---- 工作台 E10 ----
  getDashboard: () => request.get('/api/dashboard'),

  // ---- 错题本 E13–E16 ----
  getNotebooks: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.q) qs.set('q', params.q)
    if (params.page) qs.set('page', params.page)
    qs.set('pageSize', params.pageSize || 100)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request.get(`/api/notebooks${suffix}`)
  },
  createNotebook: (body) => request.post('/api/notebooks', body),
  renameNotebook: (id, body) => request.patch(`/api/notebooks/${id}`, body),
  deleteNotebook: (id) => request.delete(`/api/notebooks/${id}`),

  // ---- 错题 E17–E24 ----
  getEntries: (notebookId, params = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, v) })
    if (!qs.has('pageSize')) qs.set('pageSize', 20)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request.get(`/api/notebooks/${notebookId}/entries${suffix}`)
  },
  getEntry: (id) => request.get(`/api/entries/${id}`),
  // E18 需要 Idempotency-Key 幂等头
  createEntry: async (notebookId, body) => {
    const idemKey = (crypto?.randomUUID?.() || `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`)
    return request.post(`/api/notebooks/${notebookId}/entries`, body, {
      headers: { 'Idempotency-Key': idemKey },
    })
  },
  updateEntry: (id, body) => request.patch(`/api/entries/${id}`, body),
  deleteEntry: (id) => request.delete(`/api/entries/${id}`),
  batchDeleteEntries: (entryIds) => request.post('/api/entries/batch-delete', { entryIds }),
  regenerateEntry: (id, feature = 'GENERAL') => request.post(`/api/entries/${id}/regenerate`, { feature }),

  // ---- AI 分析 E25 ----
  analyze: (body) => request.post('/api/analyze', body),

  // ---- 标签 E26–E30 ----
  getTags: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.subject) qs.set('subject', params.subject)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request.get(`/api/tags${suffix}`)
  },
  createTag: (body) => request.post('/api/tags', body),
  renameTag: (id, body) => request.patch(`/api/tags/${id}`, body),
  deleteTag: (id) => request.delete(`/api/tags/${id}`),

  // ---- 举一反三 E32–E36 ----
  generatePractice: (body) => request.post('/api/practice/generate', body),
  answerPractice: (id, userAnswer) => request.post(`/api/practice/${id}/answer`, { userAnswer }),
  judgePractice: (id, result, note) => request.post(`/api/practice/${id}/judge`, { result, note }),
  getPracticeRecords: (params = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v) })
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request.get(`/api/practice/records${suffix}`)
  },
  clearPracticeRecords: () => request.delete('/api/practice/records'),

  // ---- 复习 E37–E39 ----
  getReviewsToday: () => request.get('/api/reviews/today'),
  submitReview: (entryId, body) => request.post(`/api/reviews/entries/${entryId}`, body),
  getReviewPlan: (params = {}) => {
    const qs = new URLSearchParams()
    if (params.from) qs.set('from', params.from)
    if (params.to) qs.set('to', params.to)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request.get(`/api/reviews/plan${suffix}`)
  },

  // ---- 统计 E40–E44 ----
  getStatsOverview: () => request.get('/api/stats/overview'),
  getEntriesTrend: (days = 30) => request.get(`/api/stats/entries/trend?days=${days}`),
  getEntriesBySubject: () => request.get('/api/stats/entries/by-subject'),
  getPracticeByDifficulty: () => request.get('/api/stats/practice/by-difficulty'),
  getActivity: () => request.get('/api/stats/activity'),

  // ---- 打印 / 备份 E58–E64 ----
  createPrintJob: (body) => request.post('/api/print/data', body),
  getExports: () => request.get('/api/exports'),
  createExport: (body) => request.post('/api/exports', body),
  precheckImport: (body) => request.post('/api/imports/precheck', body),
  confirmImport: (body) => request.post('/api/imports/confirm', body),

  // ---- 个人资料 E05/E06 ----
  getProfile: () => request.get('/api/users/me'),
  updateProfile: (body) => request.patch('/api/users/me', body),

  // ===================================================================
  // 以下为纯展示/演示壳页面保留的本地数据（不对应后端业务实体，
  // 不再发起虚假的 /api/student/* HTTP 请求）
  // ===================================================================
  getWorkbenchStats: () => Promise.resolve({ data: m.workbenchStats }),
  getNotebookOptions: () => Promise.resolve({ data: m.notebookOptions }),
  getUploadMethods: () => Promise.resolve({ data: m.uploadMethods }),
  getTodayReview: () => Promise.resolve({ data: m.todayReview }),
  getRecent: () => Promise.resolve({ data: m.recentQuestions }),
  getQuestions: () => Promise.resolve({ data: { list: m.questionList, meta: m.questionListMeta } }),
  getFilterQuestions: () => Promise.resolve({ data: m.filterQuestions }),
  getUploadSteps: () => Promise.resolve({ data: m.uploadSteps }),
  getSampleQuestion: () => Promise.resolve({ data: m.sampleQuestion }),
  getBatchImages: () => Promise.resolve({ data: m.batchImages }),
  getPaperPages: () => Promise.resolve({ data: m.paperPages }),
  getPaperSessions: () => Promise.resolve({ data: m.recentPaperSessions }),
  getQuestionDetail: () => Promise.resolve({ data: m.questionDetail }),
  getEditQuestion: () => Promise.resolve({ data: m.editQuestion }),
  getKnowledgeTree: () => Promise.resolve({ data: m.knowledgeTree }),
  getSimilarSetup: () => Promise.resolve({ data: m.similarSetup }),
  getSimilarQuestion: () => Promise.resolve({ data: m.similarQuestion }),
  getPracticeResult: () => Promise.resolve({ data: m.practiceResult }),
  getPracticeHistory: () => Promise.resolve({ data: m.practiceHistory }),
  getReviewQueue: () => Promise.resolve({ data: m.reviewQueue }),
  getReviewQuestion: () => Promise.resolve({ data: m.reviewQuestion }),
  getReviewComplete: () => Promise.resolve({ data: m.reviewComplete }),
  getStats: () => Promise.resolve({ data: m.statsData }),
  getPrintData: () => Promise.resolve({ data: m.printData }),
  getBackup: () => Promise.resolve({ data: m.dataBackup }),
  getProfileLocal: () => Promise.resolve({ data: m.profile }),
}

export default studentApi
