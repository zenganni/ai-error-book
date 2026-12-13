/**
 * 中央数据 Store = 后端门面（ENG-002 §7）
 * 读：内存快照（hydrate 后只读，localStorage 退为冷启动缓存）
 * 写：mutate() 乐观改快照 → 打后端 → 用服务端权威值覆盖 → bump 版本触发重渲染
 * 页面继续同步调用 store.getXxx()，不感知后端存在（Q8：页面零改动）。
 */

import http, { ApiError } from '../api/http.js'
import { hydrateSnapshot } from './hydrate.js'
import * as M from './mappers.js'
import { label, code } from './enums.js'
import { pad, todayStr, nowStr, parseDay, addDays, diffDays, fmtDay, fmtDateTime, isoDay } from '../utils/date.js'
import { fmtSize } from '../utils/format.js'

const KEY = 'ai-notebook-store'
const SEED_VERSION = 3

/** 艾宾浩斯复习间隔（天）——与服务端 services/review.js 的 INTERVALS 同口径（V1） */
const REVIEW_INTERVALS = [1, 2, 4, 8, 15, 30]

// ---------- 字符串 / 统计辅助（日期与体积格式化见 utils/date.js、utils/format.js）----------

/** 字符串哈希（用于 AI 结果缓存键，djb2 变体） */
function hashString(str) {
  let h = 5381
  const s = String(str)
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0').repeat(2).slice(0, 16)
}

/** 稳定伪随机整数：同一 key 每次运行结果一致，用于演示数据生成；取哈希低位避免相邻 key 同值 */
function seededInt(key, range) {
  const n = parseInt(hashString(key).slice(-6), 16)
  return n % (range + 1)
}

/** 计算连续练习天数（按记录日期去重后从最近一天向前数） */
function computeStreak(records) {
  const days = [...new Set(records.map((r) => r.date))].sort()
  if (!days.length) return 0
  let streak = 1
  for (let i = days.length - 1; i > 0; i--) {
    if (diffDays(days[i - 1], days[i]) === 1) streak++
    else break
  }
  return streak
}

/** 本机演示数据（错题/练习/复习）归属的学生 ID，家长与教学统计优先取真实数据 */
const LOCAL_STUDENT_ID = 1

/** 班级演示名单：张同学(5) 为停用账号，用于演示未提交与停用并存 */
const CLASS_1_MEMBERS = [1, 4, 5, 6, 7, 8, 9]

/**
 * 作业种子计划（清单 76/77/78）
 * deadlineOffset 相对今天，保证任何时候打开演示都能同时出现「待提交 / 已提交 / 已批改 / 迟交」四种状态。
 * members：studentId → 提交状态（已提交 / 已批改 / 迟交 / 未提交）
 */
const ASSIGNMENT_PLAN = [
  {
    id: 1, title: '函数与方程专项练习', subject: '数学', deadlineOffset: 3, deadlineTime: '20:00',
    description: '完成课本 P32 练习 1–5 题，写出完整解题步骤。',
    requirement: '需写出配方、求根与区间讨论过程；拍照作答请保证字迹清晰。',
    allowResubmit: false,
    members: { 4: '已提交', 6: '已批改', 7: '已批改', 8: '未提交', 9: '已提交' },
  },
  {
    id: 2, title: '英语定语从句巩固', subject: '英语', deadlineOffset: 1, deadlineTime: '22:00',
    description: '完成定语从句专项 20 题，并整理 3 个易错句型。',
    requirement: '在线作答可直接填写文字，也可上传手写拍照。',
    allowResubmit: false,
    members: { 1: '已提交', 4: '已提交', 6: '未提交', 7: '已提交', 9: '已批改' },
  },
  {
    id: 3, title: '物理受力分析周测', subject: '物理', deadlineOffset: -2, deadlineTime: '18:00',
    description: '斜面受力分析 5 题，要求画出受力示意图。',
    requirement: '未在原截止时间前提交的作业会标记为迟交。',
    allowResubmit: false,
    members: { 1: '已批改', 4: '已批改', 5: '未提交', 6: '迟交', 8: '已批改' },
  },
  {
    id: 4, title: '数学阶段综合测评', subject: '数学', deadlineOffset: -5, deadlineTime: '20:00',
    description: '阶段综合卷一套，限时 60 分钟。',
    requirement: '错过截止时间仍未提交，本次成绩记为缺交。',
    allowResubmit: false,
    members: { 1: '未提交', 4: '迟交', 6: '已批改', 7: '已批改', 8: '未提交', 9: '已批改' },
  },
  {
    id: 5, title: '语文古诗文默写', subject: '语文', deadlineOffset: 7, deadlineTime: '20:00',
    description: '默写《劝学》节选并订正错字。',
    requirement: '本次作业老师允许提交后重新提交一次。',
    allowResubmit: true,
    members: { 1: '已提交', 4: '未提交', 7: '已提交', 9: '未提交' },
  },
]

const GRADED_COMMENTS = [
  '整体掌握良好，注意区间端点的取舍。',
  '步骤完整，计算有 1 处失误，已在逐题批注中标出。',
  '思路正确，书写的规范性可再加强。',
]

/** 由作业计划生成 assignments + submissions（演示批改数据同步生成） */
function buildHomeworkSeed() {
  const assignments = []
  const submissions = []
  ASSIGNMENT_PLAN.forEach((plan) => {
    const deadline = addDays(new Date(), plan.deadlineOffset)
    assignments.push({
      id: plan.id,
      title: plan.title,
      subject: plan.subject,
      classId: 1,
      deadline,
      deadlineTime: plan.deadlineTime,
      description: plan.description,
      requirement: plan.requirement,
      allowResubmit: plan.allowResubmit,
      teacher: '陈老师',
      createdAt: addDays(new Date(), plan.deadlineOffset - 6),
      submitted: 0,
      total: CLASS_1_MEMBERS.length,
      status: plan.deadlineOffset < 0 ? '已截止' : '进行中',
    })
    Object.entries(plan.members).forEach(([sid, st]) => {
      const studentId = Number(sid)
      if (st === '未提交') return
      const late = st === '迟交'
      const dayOffset = plan.deadlineOffset - (late ? -1 : 1)
      const submittedAt = `${addDays(new Date(), dayOffset)} ${late ? '21' : '19'}:${pad((studentId * 7 + plan.id * 5) % 60)}`
      const graded = st === '已批改'
      const score = graded ? 72 + seededInt(`score-${plan.id}-${studentId}`, 26) : null
      submissions.push({
        id: nextId(submissions),
        assignmentId: plan.id,
        studentId,
        text: `${plan.title}作答：第 1、2 题用配方法求解；第 3 题结合图象讨论区间最值。`,
        images: [{ name: `${plan.subject}作答-${studentId}-1.jpg`, size: `${620 + seededInt(`sz-${studentId}-${plan.id}`, 420)} KB`, url: null }],
        submittedAt,
        late,
        status: graded ? '已批改' : '待批改',
        score,
        comment: graded ? GRADED_COMMENTS[seededInt(`cm-${plan.id}-${studentId}`, GRADED_COMMENTS.length - 1)] : '',
        items: graded
          ? [1, 2, 3].map((no) => {
              const wrong = seededInt(`it-${plan.id}-${studentId}-${no}`, 3) === 0
              return {
                no,
                question: `${no}. ${plan.title} · 第 ${no} 小题`,
                result: wrong ? '错误' : '正确',
                score: wrong ? 20 + seededInt(`s-${no}-${studentId}`, 10) : 25,
                note: wrong ? '此处判断方向有误，订正后请重新练习同类题。' : '解答准确，步骤清晰。',
              }
            })
          : [],
      })
    })
    const submittedCount = submissions.filter((s) => s.assignmentId === plan.id).length
    const target = assignments.find((a) => a.id === plan.id)
    target.submitted = submittedCount
  })
  return { assignments, submissions }
}

const HOMEWORK_SEED = buildHomeworkSeed()

/**
 * 同班同学学习快照（演示数据，真实环境由后端按学生聚合 Entry/Review/Practice）
 * 本机演示学生（LOCAL_STUDENT_ID）的数据由 store 实时集合计算，不在此列。
 */
const studentSnapshotSeed = [
  { studentId: 4, totalEntries: 52, masteredCount: 33, subjects: [['数学', 30, 20], ['英语', 13, 8], ['物理', 9, 5]], weak: [['图象与性质', 9, 5], ['二次函数', 8, 4], ['受力分析', 6, 3]], practiceTotal: 46, practiceRight: 31, review: { dueToday: 3, overdue: 2, weekTotal: 21, weekDone: 15 } },
  { studentId: 5, totalEntries: 38, masteredCount: 15, subjects: [['数学', 22, 9], ['英语', 10, 4], ['化学', 6, 2]], weak: [['函数单调性', 8, 6], ['判别式', 7, 5], ['定语从句', 5, 3]], practiceTotal: 24, practiceRight: 12, review: { dueToday: 5, overdue: 6, weekTotal: 18, weekDone: 7 } },
  { studentId: 6, totalEntries: 61, masteredCount: 45, subjects: [['数学', 34, 26], ['物理', 16, 12], ['英语', 11, 7]], weak: [['区间最值', 7, 3], ['牛顿第二定律', 6, 2], ['奇偶性', 5, 2]], practiceTotal: 58, practiceRight: 45, review: { dueToday: 2, overdue: 0, weekTotal: 24, weekDone: 21 } },
  { studentId: 7, totalEntries: 44, masteredCount: 26, subjects: [['数学', 25, 15], ['语文', 12, 7], ['英语', 7, 4]], weak: [['配方法', 8, 4], ['古诗文默写', 6, 3], ['函数单调性', 5, 3]], practiceTotal: 33, practiceRight: 21, review: { dueToday: 4, overdue: 1, weekTotal: 19, weekDone: 13 } },
  { studentId: 8, totalEntries: 57, masteredCount: 39, subjects: [['物理', 26, 19], ['数学', 24, 16], ['化学', 7, 4]], weak: [['受力分析', 9, 4], ['动量守恒', 6, 3], ['图象与性质', 5, 2]], practiceTotal: 49, practiceRight: 36, review: { dueToday: 1, overdue: 0, weekTotal: 22, weekDone: 19 } },
  { studentId: 9, totalEntries: 35, masteredCount: 17, subjects: [['英语', 18, 9], ['数学', 13, 6], ['历史', 4, 2]], weak: [['定语从句', 9, 6], ['一元二次方程', 7, 4], ['判别式', 4, 3]], practiceTotal: 27, practiceRight: 15, review: { dueToday: 3, overdue: 3, weekTotal: 16, weekDone: 9 } },
]

// 初始种子数据
const seed = {
  schemaVersion: SEED_VERSION,
  // 用户表：只由 E72/E05 灌入，客户端不预置演示账号（含明文口令的假数据会随构建产物泄露）
  // 本地 mock 演示账号（仅离线降级登录使用；hydrate 灌入服务端用户后会被替换）
  users: [
    { id: 1, username: 'student', password: '123456', name: '林同学', role: 'student', email: 'student@example.com', stage: '高中', grade: '高一', enrollYear: '2026', firstLogin: false, status: '正常', lastActive: '2026-10-09' },
    { id: 2, username: 'teacher', password: '123456', name: '陈老师', role: 'teacher', email: 'teacher@example.com', firstLogin: false, status: '正常', lastActive: '2026-10-09' },
    { id: 3, username: 'admin', password: '123456', name: '管理员', role: 'admin', email: 'admin@example.com', firstLogin: false, isSuper: true, status: '正常', lastActive: '2026-10-09' },
    { id: 4, username: 'wang', password: '123456', name: '王同学', role: 'student', email: 'wang@example.com', firstLogin: false, status: '正常', lastActive: '2026-10-08' },
    { id: 5, username: 'zhang', password: '123456', name: '张同学', role: 'student', email: 'zhang@example.com', firstLogin: false, status: '停用', lastActive: '2026-09-20' },
  ],
  // 错题本
  notebooks: [
    { id: 1, name: '数学 · 高一函数', desc: '函数、方程、图象', count: 64, date: '2026.09.23', color: '#3b82f6' },
    { id: 2, name: '英语 · 阅读精练', desc: '阅读理解、语法', count: 32, date: '2026.09.23', color: '#10b981' },
    { id: 3, name: '物理 · 力与运动', desc: '受力分析、运动学', count: 28, date: '2026.09.23', color: '#f59e0b' },
    { id: 4, name: '期中复习整理', desc: '跨学科复习归档', count: 4, date: '2026.09.23', color: '#8b5cf6' },
  ],
  // 错题
  questions: [
    { id: 1, notebookId: 1, subject: '数学', status: '复习中', title: '已知函数 f(x) = x² − 4x + 3，求交点与最小值。', question: '已知函数 f(x) = x² − 4x + 3。\n(1) 求函数图象与 x 轴的交点；\n(2) 求函数在区间 [0, 3] 上的最小值。', answer: '交点：(1, 0)、(3, 0)；区间最小值：−1。', analysis: '配方得 f(x) = (x−2)²−1。令 f(x)=0，解得 x=1 或 3。顶点 x=2 在 [0,3] 内，因此最小值在 x=2 处取得。', note: '先检查顶点是否在给定区间内，再比较端点值。', tags: ['二次函数', '最值'], source: '拍照录入', reason: '答错', errorType: '概念不清', grade: '高一上', level: 'A 卷', mastery: '复习中', nextReview: '2026.10.07', date: '2026.10.06', image: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?w=800' },
    { id: 2, notebookId: 1, subject: '数学', status: '新题', title: '二次函数的对称轴与最值：如何使用配方法？', question: '求函数 f(x) = 2x² − 8x + 5 的对称轴和最小值。', answer: '对称轴 x=2，最小值 −3。', analysis: 'f(x)=2(x−2)²−3，顶点 (2,−3)。', note: '', tags: ['二次函数', '配方法'], source: '考试', reason: '答错', errorType: '计算错误', grade: '高一上', level: 'B 卷', mastery: '新题', nextReview: '2026.10.07', date: '2026.10.06' },
    { id: 3, notebookId: 1, subject: '数学', status: '已掌握', title: '函数的单调区间与图象性质。', question: '判断 f(x) = x² − 4x + 3 的单调区间。', answer: '在 (−∞,2) 单调递减，在 (2,+∞) 单调递增。', analysis: '对称轴 x=2，开口向上。', note: '已掌握，无需复习。', tags: ['函数单调性'], source: '作业', reason: '答错', errorType: '概念不清', grade: '高一上', level: 'A 卷', mastery: '已掌握', nextReview: '2026.10.15', date: '2026.09.28' },
  ],
  // 知识点树
  knowledge: {
    subjects: ['数学', '英语', '语文', '物理', '化学', '生物', '历史', '地理', '政治'],
    math: [
      { name: '函数', children: ['二次函数', '图象与性质', '区间最值', '函数单调性', '奇偶性'] },
      { name: '方程', children: ['一元二次方程', '因式分解', '判别式'] },
    ],
  },
  // AI 配置
  aiConfig: {
    provider: 'Gemini',
    providerOptions: ['Gemini', 'OpenAI 兼容', 'Azure OpenAI', '智谱 AI'],
    endpoint: 'https://ai.example.com/v1',
    apiKey: '••••••••••••••••',
    model: 'gemini-2.0-flash',
    timeout: 180,
    costLimit: 100,
  },
  // 班级
  classes: [
    { id: 1, name: '高一（3）班 · 数学', code: 'DEMO26', teacher: '陈老师', subject: '数学', grade: '高一', studentCount: CLASS_1_MEMBERS.length, createdAt: '2026.09.01', members: CLASS_1_MEMBERS.slice() },
  ],
  // 作业（清单 76：林威威负责布置与管理；此处按 ASSIGNMENT_PLAN 生成，字段与提交数据联动）
  assignments: HOMEWORK_SEED.assignments,
  // 作业提交（清单 77/78：学生提交与批改结果）
  submissions: HOMEWORK_SEED.submissions,
  // 同班学习快照（清单 79/104：非本机数据归属学生的演示聚合）
  studentSnapshots: studentSnapshotSeed,
  // 家长绑定（预置两条演示关联，供只读查看页取孩子数据）
  parentBindings: [
    { id: 1, parentName: '林妈妈', childId: 1, childName: '林同学', createdAt: '2026.09.05' },
    { id: 2, parentName: '林妈妈', childId: 4, childName: '王同学', createdAt: '2026.09.20' },
  ],
  // 登录失败计数（速率限制，本地 mock 登录路径使用）
  loginAttempts: {},
  // 系统配置（本地降级路径使用；在线时以服务端 E70/E71 为准，见 appConfig）
  systemConfig: {
    registrationOpen: true, // 开放注册开关（管理员可切换）
  },

  // ============================================================
  // 以下为梁琦润负责模块新增集合（schemaVersion ≥ 2）
  // 覆盖：举一反三 / 练习 / 复习 / 整卷 · OCR 会话 / AI 缓存 / 备份 / 日志 / 系统配置
  // ============================================================

  // 练习作答记录（E35 灌入，客户端不预置演示作答）
  practiceRecords: [],

  // 复习记录（E44 灌入；统计口径一律以服务端队列与记录为准，不留演示行）
  reviewLogs: [],

  // 整卷 / OCR 会话（E46 列表 + E47 详情灌入，30 天保留与回收归服务端）
  sheetSessions: [],

  // AI 结果缓存（E119 灌入；缓存在服务端进程内，无演示种子）
  aiCache: [],

  // 数据备份（E80 灌入）
  backups: [],

  // 系统日志（E75 灌入的 audit_logs；客户端不再自打日志，§6.12 行 56）
  systemLogs: [],

  // 系统配置：registrationOpen 等来自 E70/E71；autoBackup* 无服务端调度（G-18）只记录本机。
  // 版本号取自 E05 的 appVersion，构建时间与 Git 无端点（G-27），此处不放本机假值。
  appConfig: {
    registrationOpen: true,
    autoBackup: true,
    autoBackupCron: '每天 03:00',
    cacheRetentionDays: 30,
  },
}

/**
 * 从 localStorage 读取；无数据则落种子。
 * 旧版本数据结构缺少新增集合时，按 seed 补齐缺失的顶层键（不覆盖已有值），
 * 避免升级后新页面读取到 undefined。
 */
function load() {
  let stored = null
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) stored = JSON.parse(raw)
  } catch (e) { /* ignore */ }

  if (!stored || typeof stored !== 'object') {
    const seeded = JSON.parse(JSON.stringify(seed))
    seeded._provenance = 'seed'
    localStorage.setItem(KEY, JSON.stringify(seeded))
    return seeded
  }

  let migrated = false
  Object.keys(seed).forEach((k) => {
    if (!(k in stored)) {
      stored[k] = JSON.parse(JSON.stringify(seed[k]))
      migrated = true
    }
  })
  if (stored.schemaVersion !== SEED_VERSION) {
    stored.schemaVersion = SEED_VERSION
    migrated = true
  }
  if (!stored._provenance) {
    // 老缓存没有来源标记：按是否已有服务端别名映射判定，避免把真数据当种子清掉
    const hasRid = (stored.questions || []).some((q) => q && q.rid) || (stored.notebooks || []).some((n) => n && n.rid)
    stored._provenance = hasRid ? 'server' : 'seed'
    migrated = true
  }
  if (migrated) {
    try { localStorage.setItem(KEY, JSON.stringify(stored)) } catch (e) { /* ignore */ }
  }
  return stored
}

let state = load()

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch (e) {
    // localStorage 配额超限：改存不含图片 dataURL 的副本，保证文本与统计不丢
    const stripped = JSON.parse(JSON.stringify(state))
    ;(stripped.submissions || []).forEach((s) => { (s.images || []).forEach((img) => { img.url = null }) })
    try { localStorage.setItem(KEY, JSON.stringify(stripped)) } catch (e2) { /* 仍失败则本次变更仅存内存 */ }
  }
}

// 生成 ID
function nextId(arr) {
  return arr.length ? Math.max(...arr.map(x => x.id)) + 1 : 1
}

// ============================================================
// 门面核心：id 别名 / 版本订阅 / hydrate / 写透
// ============================================================

/** 需要 int ↔ cuid 双向别名的集合（V2） */
const ALIAS_COLLECTIONS = [
  'users',
  'notebooks',
  'questions',
  'tags',
  'classes',
  'assignments',
  'submissions',
  'practiceRecords',
  'reviewLogs',
  'sheetSessions',
  'sheetPages',
  'sheetQuestions',
  'aiCache',
  'backups',
  'systemLogs',
  'parentBindings',
  'dataTasks',
]

/** hydrate 之外新增的派生槽位默认值（页面在数据到达前读到空数组/0，走各自既有 loading） */
const SNAPSHOT_DEFAULTS = {
  me: null,
  tags: [],
  dashboard: null,
  stats: { overview: null, trend: [], subject: [], difficulty: [], activity: [] },
  reviews: { today: null, plan: [] },
  practiceMeta: { total: 0, accuracy: 0 },
  assignmentViews: [],
  assignmentCounters: null,
  classOverviews: {},
  studentSnapshotsByRid: {},
  childSnapshots: {},
  childReviewProgress: {},
  childHomework: {},
  parentChildren: [],
  parentOverview: null,
  parentRequests: [],
  parentCodes: null,
  adminOverview: null,
  adminStats: null,
  credentials: [],
  logTotal: 0,
  backupTotal: 0,
  aiCacheStats: null,
  exportTasks: [],
}

function ensureAlias() {
  if (!state._alias || typeof state._alias !== 'object') state._alias = {}
  if (!state._aliasSeq || typeof state._aliasSeq !== 'object') state._aliasSeq = {}
  ALIAS_COLLECTIONS.forEach((c) => {
    if (!state._alias[c]) state._alias[c] = { byRid: {}, byId: {} }
  })
  // 别名序列取已有映射的最大值，保证新记录不会撞已占用的整数 id
  ALIAS_COLLECTIONS.forEach((c) => {
    const ids = Object.values(state._alias[c].byId).length ? Object.values(state._alias[c].byRid) : []
    const max = ids.length ? Math.max(...ids, 0) : 0
    state._aliasSeq[c] = Math.max(state._aliasSeq[c] || 0, max)
  })
}

Object.keys(SNAPSHOT_DEFAULTS).forEach((k) => {
  if (state[k] === undefined) state[k] = JSON.parse(JSON.stringify(SNAPSHOT_DEFAULTS[k]))
})
ensureAlias()

/**
 * 服务端 cuid ⇄ 快照整数 id
 * 页面里 `Number(id)`、`/notebook/3`、`a.id === s.assignmentId` 全部按整数比较，
 * 因此快照继续存整数，cuid 挂在同一条记录的 `rid` 上（V2）。
 */
export const alias = {
  localId(collection, rid) {
    if (rid === undefined || rid === null) return null
    const key = String(rid)
    const table = state._alias[collection] || (state._alias[collection] = { byRid: {}, byId: {} })
    if (table.byRid[key]) return table.byRid[key]
    const next = (state._aliasSeq[collection] || 0) + 1
    state._aliasSeq[collection] = next
    table.byRid[key] = next
    table.byId[String(next)] = key
    return next
  },
  /** 页面传入的 id（整数或已是 cuid）→ 服务端 id；解析不出返回 null */
  remoteId(collection, id) {
    if (id === undefined || id === null || id === '') return null
    const key = String(id)
    if (!/^\d+$/.test(key)) return key
    const table = state._alias[collection]
    if (table?.byId[key]) return table.byId[key]
    const row = (state[collection] || []).find((x) => x && x.id === Number(id))
    return row?.rid || null
  },
  /** 写请求回来后，把服务端权威 id 登记到本地别名（新建记录用） */
  bind(collection, rid, localIdValue) {
    const table = state._alias[collection] || (state._alias[collection] = { byRid: {}, byId: {} })
    if (!table.byRid[String(rid)]) {
      const id = localIdValue ?? (state._aliasSeq[collection] || 0) + 1
      state._aliasSeq[collection] = Math.max(state._aliasSeq[collection] || 0, id)
      table.byRid[String(rid)] = id
      table.byId[String(id)] = String(rid)
      return id
    }
    return table.byRid[String(rid)]
  },
}
const ctx = alias

// ---------- 版本订阅 ----------

const listeners = new Set()
let version = 0
/**
 * 快照代际：每次整批换数据（hydrate 灌入、登出清空）+1，写透 bump 不动它。
 * Provider 用它做 key：代际变了说明数据集整体换血，此时重挂载才是对的
 * （页面里 `useMemo(..., [])` 的稳定依赖只会留住上一代数据）；
 * 同一代内的乐观写仍只是重渲染，表单草稿、滚动位置不丢。
 */
let epoch = 0
let pendingHydrate = null

const snapshotMeta = { status: 'idle', role: null, error: null, misses: [], at: null }

function bump() {
  version += 1
  listeners.forEach((cb) => {
    try { cb() } catch (e) { /* 单个订阅者异常不阻断通知 */ }
  })
}

function bumpEpoch() {
  epoch += 1
  bump()
}

export function subscribe(cb) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function getVersion() {
  return version
}

export function getEpoch() {
  return epoch
}

export function getSnapshotMeta() {
  return { ...snapshotMeta, version }
}

// ---------- hydrate ----------

/** hydrate 的 patch 键 → 快照落位（语义键与 state 字段不同名时在此显式对应） */
const APPLY = {
  me: (v) => { state.me = v },
  notebooks: (v) => { state.notebooks = v },
  tags: (v) => { state.tags = v },
  questions: (v) => { state.questions = v.items },
  dashboard: (v) => { state.dashboard = v },
  statsOverview: (v) => { state.stats.overview = v },
  statsTrend: (v) => { state.stats.trend = v },
  statsSubject: (v) => { state.stats.subject = v },
  statsDifficulty: (v) => { state.stats.difficulty = v },
  statsActivity: (v) => { state.stats.activity = v },
  reviewsToday: (v) => { state.reviews.today = v },
  reviewPlan: (v) => { state.reviews.plan = v },
  practiceRecords: (v) => {
    state.practiceRecords = v.items
    state.practiceMeta = { total: v.total, accuracy: v.accuracy }
  },
  sheetSessions: (v) => { state.sheetSessions = v },
  exportTasks: (v) => { state.exports = v; state.exportTasks = v },
  assignmentViews: (v) => {
    state.assignmentViews = v.items
    state.assignmentCounters = v.counters
  },
  joinedClasses: (v) => { state.classes = v },
  // 两个 scope 都在 patch 里时，APPLY_ORDER 保证 teachingClasses 后灌、覆盖 joined 的结果
  teachingClasses: (v) => { state.classes = v },
  classMembers: (byRid) => {
    state.classes.forEach((c) => {
      const rows = byRid[c.rid]
      if (rows) {
        c.memberRows = rows
        // E86 连教师本人一起下发（role=TEACHER），成员表与 studentCount 只算学生
        const students = rows.filter((r) => r.role === 'student')
        c.members = students.map((r) => r.id)
        if (!c.studentCount) c.studentCount = students.length
      }
    })
    // 教师/家长无管理员权限时，users 集合为空，班级成员就是唯一的用户来源
    const known = new Set(state.users.map((u) => u.rid))
    Object.values(byRid).flat().forEach((m) => {
      if (!known.has(m.rid)) state.users.push(m)
    })
  },
  classOverviews: (byRid) => { state.classOverviews = byRid },
  studentSnapshots: (byRid) => {
    state.studentSnapshotsByRid = { ...state.studentSnapshotsByRid, ...byRid }
    state.studentSnapshots = Object.values(state.studentSnapshotsByRid).map(toSnapshotSeedRow)
  },
  assignments: (v) => { state.assignments = v },
  submissions: (v) => { state.submissions = v },
  users: (v) => { state.users = v },
  systemLogs: (v) => { state.systemLogs = v.items; state.logTotal = v.total },
  aiConfigRows: (rows) => {
    const general = rows.find((r) => r.feature === 'GENERAL') || rows[0]
    if (!general) return
    state.aiConfig = {
      ...state.aiConfig,
      provider: general.provider,
      endpoint: general.endpoint,
      apiKey: general.apiKeyMasked || '',
      model: general.model,
      timeout: general.timeout,
      aiConfigRows: rows,
    }
  },
  backups: (v) => { state.backups = v.items; state.backupTotal = v.total },
  aiCache: (v) => { state.aiCache = v.items; state.aiCacheStats = v.stats },
  adminOverview: (v) => { state.adminOverview = v },
  credentials: (v) => { state.credentials = v },
  appFlags: applyConfigFlags,
  parentCodes: (v) => { state.parentCodes = v; state.parentBindings = v.bindings },
  parentRequests: (v) => { state.parentRequests = v.items },
  parentOverview: (v) => {
    state.parentOverview = v
    if (v.children.length) state.parentChildren = v.children
  },
  parentChildren: (v) => { state.parentChildren = v },
  childSnapshots: (byRid) => {
    state.childSnapshots = byRid
    state.studentSnapshotsByRid = byRid
    state.studentSnapshots = Object.values(byRid).map(toSnapshotSeedRow)
  },
  childReviewProgress: (byRid) => { state.childReviewProgress = byRid },
  childHomework: (byRid) => { state.childHomework = byRid },
}

/**
 * patch 键的落位顺序。Promise 完成顺序不确定，而 classMembers 要把成员行回填进 state.classes、
 * users 又是成员行的兜底来源，必须先建集合再灌成员。
 */
const APPLY_ORDER = [
  'me',
  'users',
  'notebooks',
  'tags',
  'questions',
  'joinedClasses',
  'teachingClasses',
  'classOverviews',
  'classMembers',
  'studentSnapshots',
  'assignments',
  'assignmentViews',
  'submissions',
  'dashboard',
  'statsOverview',
  'statsTrend',
  'statsSubject',
  'statsDifficulty',
  'statsActivity',
  'reviewsToday',
  'reviewPlan',
  'practiceRecords',
  'sheetSessions',
  'exportTasks',
  'parentCodes',
  'parentRequests',
  'parentOverview',
  'parentChildren',
  'childSnapshots',
  'childReviewProgress',
  'childHomework',
  'adminOverview',
  'aiConfigRows',
  'appFlags',
  'credentials',
  'systemLogs',
  'aiCache',
  'backups',
]
const APPLY_ORDER_SET = new Set(APPLY_ORDER)

/**
 * 演示种子行没有 rid，会被页面当成真数据参与统计。首次灌入前把它们请出快照，
 * 此后（_provenance='server'）不再执行，保留逐域缓存。
 */
function evictSeed() {
  ALIAS_COLLECTIONS.forEach((c) => { state[c] = (state[c] || []).filter((x) => x && x.rid) })
  Object.entries(SNAPSHOT_DEFAULTS).forEach(([k, v]) => { state[k] = JSON.parse(JSON.stringify(v)) })
  state.knowledge = []
  state.studentSnapshots = []
  state._alias = {}
  state._aliasSeq = {}
  ensureAlias()
}

function applyPatch(patch, misses) {
  const ordered = [
    ...APPLY_ORDER.filter((key) => key in patch),
    // 未列入顺序表的新键按完成顺序追加，避免漏灌
    ...Object.keys(patch).filter((key) => !APPLY_ORDER_SET.has(key)),
  ]
  for (const key of ordered) {
    const apply = APPLY[key]
    if (!apply) {
      misses.push(`${key}:no-applier`)
      continue
    }
    apply(patch[key])
  }
}

/** hydrated 学生聚合 → 与演示 seed 行同形，供 getStudentLearnSnapshot 直接取用 */
function toSnapshotSeedRow(s) {
  return {
    studentId: s.studentId,
    rid: s.rid,
    name: s.name,
    totalEntries: s.totalEntries,
    masteredCount: s.masteredCount,
    subjects: s.subjects,
    weak: s.weak,
    practiceTotal: s.practiceTotal,
    practiceRight: s.practiceRight,
    accuracy: s.accuracy,
    review: { ...s.review },
    trend14: s.trend14,
    assignments: s.assignments,
  }
}

/**
 * 服务端学生聚合行（E88 班级下钻 / E111 家长视角）→ getStudentLearnSnapshot 的返回形状。
 * 两面表都按用户 rid 建键，取到即真数据；取不到返回 null，由调用方决定回退口径。
 */
function serverStudentSnapshot(studentId) {
  const rid = alias.remoteId('users', studentId)
  if (!rid) return null
  const s = state.studentSnapshotsByRid?.[rid] || state.childSnapshots?.[rid]
  if (!s) return null
  const cls = store.getClassesForStudent(s.studentId)[0]
  const rate = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0)
  return {
    studentId: s.studentId,
    rid: s.rid,
    name: s.name,
    status: store.getUserById(s.studentId)?.status || '正常',
    className: s.className || cls?.name || '未分班',
    classId: cls?.id ?? null,
    totalEntries: s.totalEntries,
    masteredCount: s.masteredCount,
    masteredRate: rate(s.masteredCount, s.totalEntries),
    subjects: s.subjects.map(([subject, total, mastered]) => ({ subject, total, mastered, rate: total ? Math.round((mastered / total) * 100) : 0 })),
    practice: { total: s.practiceTotal, right: s.practiceRight, accuracy: `${s.accuracy ?? 0}%`, practiceAccuracy: s.accuracy ?? 0 },
    review: {
      ...s.review,
      weekRate: rate(s.review.weekDone, s.review.weekTotal),
      weekRateText: `${rate(s.review.weekDone, s.review.weekTotal)}%`,
    },
    weakTopics: s.weak.map(([topic, total, wrong]) => ({ topic, total, wrong, rate: total ? Math.round((wrong / total) * 100) : 0 })),
    trend: (s.trend14 || []).map((t) => ({ date: t.date, entries: t.count, mastered: t.mastered ?? 0 })),
    assignments: s.assignments || [],
    fromServer: true,
  }
}

/**
 * 登录后一次性灌入快照。
 * @param {object} [options] { role, selfRid, force } —— role 缺省时先问 GET /api/auth/session
 */
export function hydrate(options = {}) {
  if (pendingHydrate && !options.force) return pendingHydrate
  snapshotMeta.status = 'hydrating'
  snapshotMeta.error = null
  bump()
  pendingHydrate = (async () => {
    let scope = { role: options.role, selfRid: options.selfRid || null }
    try {
      if (!scope.role) {
        const session = await http.get('/auth/session').catch(() => null)
        if (!session?.user) {
          // 未登录：不拿上一份缓存冒充真数据，也不逐域打 401
          snapshotMeta.status = 'anonymous'
          snapshotMeta.at = new Date().toISOString()
          bump()
          return { patch: {}, misses: ['session:none'] }
        }
        scope = { role: session.user.role, selfRid: session.user.id }
      }
      // 换账号（同一浏览器先后登录两个身份）必须先丢掉上一代快照，
      // 否则上一个账号的班级/成员会残留并被新账号的页面读成自己的数据。
      if (scope.selfRid && state._identity && state._identity !== scope.selfRid) {
        resetSnapshot()
      }
      const { patch, misses } = await hydrateSnapshot(ctx, scope)
      // 快照还带着演示种子：先请出去，否则假数据会和真数据并存（清单页统计会串味）
      if (state._provenance !== 'server') {
        evictSeed()
        bump()
      }
      applyPatch(patch, misses)
      if (patch.me) {
        state._provenance = 'server'
        state._identity = patch.me.rid || scope.selfRid || null
      }
      snapshotMeta.status = misses.length ? (Object.keys(patch).length ? 'partial' : 'failed') : 'ready'
      snapshotMeta.misses = misses
      snapshotMeta.role = scope.role
      snapshotMeta.at = new Date().toISOString()
      save()
      bumpEpoch()
      return { patch, misses }
    } catch (e) {
      snapshotMeta.status = 'failed'
      snapshotMeta.error = { code: e?.code || 'COMMON_UPSTREAM', message: e?.message || '后端不可达' }
      snapshotMeta.role = scope.role || null
      bump()
      throw e
    }
  })()
  return pendingHydrate.finally(() => {
    pendingHydrate = null
  })
}

/**
 * 退出登录：丢弃服务端数据与别名表，避免下一个账号读到上一个账号的快照。
 * keepEpoch=true 时只换数据不换代际：登录失败的提示要落在同一个组件实例上，
 * 整树重挂载会把 setError / toast 一起刷掉（TC-511 / LQR-11 的根因）。
 */
export function resetSnapshot({ keepEpoch = false } = {}) {
  state._identity = null
  state._provenance = 'seed'
  ALIAS_COLLECTIONS.forEach((c) => { state._alias[c] = { byRid: {}, byId: {} }; state._aliasSeq[c] = 0 })
  Object.keys(SNAPSHOT_DEFAULTS).forEach((k) => { state[k] = JSON.parse(JSON.stringify(SNAPSHOT_DEFAULTS[k])) })
  ;['users', 'notebooks', 'questions', 'classes', 'assignments', 'submissions', 'practiceRecords', 'sheetSessions', 'aiCache', 'backups', 'systemLogs', 'parentBindings'].forEach((k) => { state[k] = [] })
  state.aiConfig = { ...state.aiConfig, provider: '', endpoint: '', apiKey: '', model: '', timeout: 180 }
  snapshotMeta.status = 'idle'
  snapshotMeta.role = null
  save()
  if (keepEpoch) bump()
  else bumpEpoch()
}

/**
 * 写透成功后给每个数组集合换一个新引用。
 * 页面普遍是 `setRows(store.getX())`：引用不变 React 就不重渲染，
 * 而门面是原地改行，所以写成功后必须换引用，否则页面停在旧列表上。
 */
function refreshRefs() {
  Object.keys(state).forEach((k) => { if (Array.isArray(state[k])) state[k] = state[k].slice() })
}

/**
 * 写透包装（§7.3）
 * 默认乐观：先改快照让页面立刻有反馈，后端失败再回滚；
 * 删除/重置类传 optimistic:false，等服务端确认再改。
 */
export async function mutate(localOp, remoteFn, options = {}) {
  const { optimistic = true } = options
  const before = optimistic ? JSON.parse(JSON.stringify(state)) : null
  if (optimistic) {
    try { localOp?.(state) } catch (e) { /* 乐观改形失败不阻断请求 */ }
    bump()
  }
  try {
    const res = await remoteFn()
    if (options.confirm) options.confirm(res, state)
    else if (!optimistic && localOp) localOp(state)
    refreshRefs()
    save()
    bump()
    return res
  } catch (e) {
    if (optimistic) {
      state = before
      ensureAlias()
      refreshRefs()
    }
    bump()
    throw e
  }
}

/** 后端不可达 / 未灌入时的显式提示（§7.8：离线写明确失败，不排队） */
export function requireOnline(collection) {
  if (snapshotMeta.status === 'ready' || snapshotMeta.status === 'partial') return
  if (snapshotMeta.status === 'failed') {
    throw new Error(snapshotMeta.error?.message || '后端不可达，本次修改未保存')
  }
  throw new Error(`数据尚在同步（${collection || '快照'}），请稍后重试`)
}

/**
 * 新建一行的写透：先占位让页面立刻可见，服务端权威行回来后覆盖同一条。
 * 占位行的整数 id 先绑到服务端 cuid 上，页面持有的那个 id 因此继续有效。
 */
async function createRow(collection, placeholder, remote, map) {
  let row = placeholder
  await mutate(
    (s) => { s[collection].unshift(placeholder) },
    remote,
    {
      confirm: (r, s) => {
        alias.bind(collection, r.id, placeholder.id)
        const mapped = map(r, ctx)
        const i = s[collection].findIndex((x) => x === row)
        if (i >= 0) s[collection][i] = mapped
        else s[collection].unshift(mapped)
        row = mapped
      },
    },
  )
  return row
}

/** 改一行的写透：本地先合入 patch，服务端回来后按权威行整行覆盖 */
async function patchRow(collection, id, remote, map, patch) {
  const localId = Number(id)
  await mutate(
    (s) => {
      const row = s[collection].find((x) => x.id === localId)
      if (row) Object.assign(row, patch || {})
    },
    remote,
    map ? { confirm: (r, s) => {
      const i = s[collection].findIndex((x) => x.id === localId)
      const mapped = map(r, ctx)
      if (i >= 0 && mapped) s[collection][i] = { ...s[collection][i], ...mapped }
    } } : undefined,
  )
  return state[collection].find((x) => x.id === localId)
}

/** 删一行的写透：等服务端确认再摘除（删除不该「先消失又弹回来」） */
async function removeRow(collection, id, remote, localRemove) {
  const localId = Number(id)
  await mutate(
    localRemove || ((s) => { s[collection] = s[collection].filter((x) => x.id !== localId) }),
    remote,
    { optimistic: false },
  )
}

/** dataURL → File（V6：上传一律 multipart，dataURL 只作上传前预览） */
function dataUrlFile(dataUrl, name, fallbackType = 'image/jpeg') {
  const m = /^data:([^;]+);base64,(.*)$/.exec(String(dataUrl || ''))
  if (!m) return null
  const bin = atob(m[2])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const ext = (m[1].split('/')[1] || 'jpg').replace('jpeg', 'jpg')
  return new File([bytes], name || `image-${Math.random().toString(36).slice(2, 8)}.${ext}`, { type: m[1] || fallbackType })
}

/** 幂等键：一次用户意图一个键，重试同一次意图由调用方复用 */
function idem(prefix = 'w') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** 只留已定义的键，避免乐观改形把未传的字段覆盖成 undefined */
function defined(obj) {
  return Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v !== undefined))
}

/** 本地错题行 → E18/E20 请求体（中文展示串反查回英文枚举，V4） */
function entryPayload(q = {}) {
  const body = {
    stem: String(q.question || q.title || '').trim(),
    answer: q.answer || null,
    analysis: q.analysis || null,
    note: q.note || null,
    subject: q.subjectCode || code('subject', q.subject) || null,
    gradeTerm: q.grade || null,
    paperLevel: q.level || null,
    errorStatus: q.errorStatusCode || code('errorStatus', q.reason || q.errorType) || 'UNKNOWN',
    mastery: q.masteryCode || code('mastery', q.mastery || q.status) || 'NEW',
    source: q.sourceCode || code('source', q.source) || 'MANUAL',
  }
  if (q.errorType) body.sourceMeta = { errorType: q.errorType }
  return body
}

/** 摊平标签树，按名字找回服务端 tagId */
function findTagByName(name) {
  const walk = (nodes) => {
    for (const n of nodes || []) {
      if (n.name === name) return n
      const hit = walk(n.children)
      if (hit) return hit
    }
    return null
  }
  return walk(state.tags)
}

/**
 * 标签名 → tagIds：命中现有标签复用，未命中的按 E27 逐个数建。
 * 服务端 E18 只认 tagIds，本地自由输入标签必须先落库。
 */
async function resolveTagIds(names) {
  const ids = []
  for (const raw of names || []) {
    const name = String(raw || '').trim()
    if (!name) continue
    const existing = findTagByName(name)
    if (existing) { ids.push(existing.rid || existing.id); continue }
    const created = await http.post('/tags', { name })
    if (created?.id) ids.push(created.id)
  }
  return [...new Set(ids)]
}

/** dataURL 图片数组 → 服务端 imageIds（V6：先 E09 逐个上传，业务体只带引用） */
async function uploadImages(images) {
  const ids = []
  for (const img of images || []) {
    if (img.rid || img.imageId) { ids.push(img.rid || img.imageId); continue }
    const file = img.file || dataUrlFile(img.url, img.name)
    if (!file) continue
    const r = await http.upload('/uploads', (() => { const f = new FormData(); f.append('file', file); return f })())
    if (r?.imageId) ids.push(r.imageId)
  }
  return ids
}

/**
 * 标签是树：E29 删除会把子节点上提，服务端返回的单行不足以缝合整树，
 * 所以标签写操作统一「等服务端确认 → 整树重取」。标签操作低频，代价可接受。
 */
async function refreshTags() {
  const rows = M.asList(await http.get('/tags')).map((t) => M.mapTag(t, ctx))
  await mutate(null, async () => rows, { optimistic: false, confirm: (r, s) => { s.tags = r } })
}

/**
 * 复习写操作后重取今日队列与排期（E37/E39 由服务端算，本地改完不自洽）。
 * 任一域失败不清空既有快照，页面继续用上一次的值。
 */
async function refreshReviews() {
  const [today, plan] = await Promise.all([
    http.get('/reviews/today').then((r) => M.mapTodayReview(r, ctx)).catch(() => null),
    http.get('/reviews/plan').then((r) => M.mapReviewPlan(r)).catch(() => null),
  ])
  if (!today && !plan) return
  await mutate(null, async () => ({ today, plan }), {
    optimistic: false,
    confirm: (r, s) => { s.reviews = { ...s.reviews, ...r } },
  })
}

/**
 * E57 批量入库后补齐错题快照：服务端只回 entryIds，
 * 整本重取（E17）才能拿到标题 / 标签 / 下次复习，并同步错题本的 entry_count。
 */
async function refreshNotebookEntries(nbLocalId) {
  const nbLocal = Number(nbLocalId)
  const nb = state.notebooks.find((x) => x.id === nbLocal)
  if (!nb?.rid) return
  const rows = M.asList(await http.get(`/notebooks/${nb.rid}/entries`, { pageSize: 100, page: 1 }))
  const mapped = rows.map((e) => M.mapEntry(e, ctx))
  await mutate(null, async () => mapped, {
    optimistic: false,
    confirm: (r, s) => {
      const others = s.questions.filter((q) => q.notebookId !== nbLocal)
      s.questions = [...mapped, ...others]
      const row = s.notebooks.find((x) => x.rid === nb.rid)
      if (row) row.count = r.length
    },
  })
}

/**
 * 整卷 / OCR 写透定位（E45–E57）。
 * 会话是「壳 + pages + questions」三层，页与题都是嵌套行，rid 直接挂在行上，
 * 因此不走 alias.remoteId（那两个集合不是顶层数组）。
 */
function sheetTarget(id) {
  const s = state.sheetSessions.find((x) => x.id === Number(id))
  if (!s) throw new Error('会话不存在或已删除')
  if (!s.rid) {
    requireOnline('sheetSessions')
    throw new Error('会话尚未同步到服务端，请刷新后重试')
  }
  return s
}

/** E47 整卷重取：结构性变化（加页 / 拆题 / 入库）后用服务端权威行覆盖快照里那一条 */
async function refreshSheetSession(rid) {
  const detail = await http.get(`/sheet-sessions/${rid}`)
  const mapped = M.mapSheetSession(detail, ctx, detail)
  await mutate(null, async () => mapped, {
    optimistic: false,
    confirm: (r, s) => {
      const i = s.sheetSessions.findIndex((x) => x.rid === r.rid)
      if (i >= 0) s.sheetSessions[i] = r
      else s.sheetSessions.unshift(r)
    },
  })
  return mapped
}

/** 单题写透：本地先改形，服务端权威题回来后整题覆盖（拖框 / 勾选这类高频操作不重拉整卷） */
async function patchSheetQuestion(s, qid, remote, patch, map) {
  const localQ = Number(qid)
  const at = () => state.sheetSessions.find((x) => x.rid === s.rid)
  await mutate(
    (st) => {
      const q = st.sheetSessions.find((x) => x.rid === s.rid)?.questions.find((x) => x.id === localQ)
      if (q) Object.assign(q, patch)
    },
    remote,
    {
      confirm: (r) => {
        const sess = at()
        const i = sess?.questions.findIndex((x) => x.id === localQ)
        if (i < 0) return
        const prev = sess.questions[i]
        const next = map ? map(r, sess) : M.mapSheetQuestion(r, ctx, sess.pages)
        // mask 是浏览器内涂抹的 dataURL、verified 是本地校对进度，服务端都无存储位（G-14）
        sess.questions[i] = { ...prev, ...next, mask: prev.mask, verified: prev.verified }
      },
    },
  )
  return at()?.questions.find((x) => x.id === localQ)
}

/** 只改快照、不打后端的本地写（G-05/G-06/G-14：服务端无对应端点或存储位） */
function localSheetEdit(localOp) {
  return mutate(localOp, async () => null, { optimistic: false })
}

// ---------- 管理域重取与配置 helpers ----------

/** 管理端列表端点（E75/E80/E119）同口径翻页：单页 100，最多 10 页 */
async function fetchAllPages(path, query = {}) {
  const first = await http.get(path, { pageSize: 100, page: 1, ...query })
  const rows = M.asList(first)
  const total = first?.total ?? rows.length
  for (let p = 2; rows.length < total && p <= 10; p++) {
    const r = await http.get(path, { pageSize: 100, page: p, ...query })
    const more = M.asList(r)
    if (!more.length) break
    rows.push(...more)
  }
  return { rows, total, raw: first }
}

async function refreshLogs() {
  const { rows, total } = await fetchAllPages('/admin/logs')
  const items = rows.map((l) => M.mapSystemLog(l, ctx))
  await mutate(null, async () => ({ items, total }), { optimistic: false, confirm: (r, s) => { s.systemLogs = r.items; s.logTotal = r.total } })
  return items
}

async function refreshBackups() {
  const { rows, total } = await fetchAllPages('/admin/backups')
  const items = rows.map((b) => M.mapBackup(b, ctx))
  await mutate(null, async () => ({ items, total }), { optimistic: false, confirm: (r, s) => { s.backups = r.items; s.backupTotal = r.total } })
  return items
}

async function refreshExportTasks() {
  const { rows } = await fetchAllPages('/exports')
  const items = rows.map((t) => M.mapDataTask(t, ctx))
  await mutate(null, async () => ({ items }), { optimistic: false, confirm: (r, s) => { s.exports = r.items; s.exportTasks = r.items } })
  return items
}

async function refreshAiCache() {
  const { rows, total, raw } = await fetchAllPages('/admin/ai-cache')
  const items = rows.map((e) => M.mapAiCache(e, ctx))
  await mutate(null, async () => ({ items, total, stats: raw.stats || null }), {
    optimistic: false,
    confirm: (r, s) => { s.aiCache = r.items; s.aiCacheStats = r.stats },
  })
  return items
}

async function refreshAdminOverview() {
  const mapped = M.mapAdminOverview(await http.get('/admin/overview'))
  await mutate(null, async () => mapped, { optimistic: false, confirm: (r, s) => { s.adminOverview = r } })
  return mapped
}

/** app_config 键 → 快照字段：与 hydrate 的 appFlags 落位同源，只覆盖本次读到的键 */
function applyConfigFlags(flags) {
  const next = { ...state.appConfig }
  if ('registration_open' in flags) next.registrationOpen = String(flags.registration_open) === 'true'
  if ('practice_intervals' in flags) next.practiceIntervals = String(flags.practice_intervals || REVIEW_INTERVALS.join(',')).split(',').map(Number)
  if ('max_tags_per_entry' in flags) next.maxTagsPerEntry = Number(flags.max_tags_per_entry) || 5
  if ('upload_max_mb' in flags) next.uploadMaxMb = Number(flags.upload_max_mb) || 20
  if ('backup_version' in flags) next.backupVersion = flags.backup_version || ''
  if ('cache_retention_days' in flags) next.cacheRetentionDays = Number(flags.cache_retention_days) || 30
  state.appConfig = next
}

/** E70 是单键端点：写成功后按服务端权威值回读，避免本地类型与库里字符串口径分叉 */
async function refreshConfig(serverKeys) {
  const entries = await Promise.all(serverKeys.map(async (k) => [k, (await http.get(`/admin/config/${k}`)).value]))
  applyConfigFlags(Object.fromEntries(entries))
}

/** E62 / E117 产物下载：raw 拿 Response，非 2xx 解析业务错误码后再抛 */
async function downloadArtifact(path, fallbackName) {
  const res = await http.get(path, null, { raw: true, timeout: 60000 })
  if (!res.ok) {
    let parsed = null
    try { parsed = await res.json() } catch { /* 错误体非 JSON 时退回 HTTP 语义 */ }
    throw new ApiError(parsed?.code || 'COMMON_UPSTREAM', res.status, parsed?.message || `下载失败（HTTP ${res.status}）`)
  }
  const blob = await res.blob()
  const cd = res.headers.get('content-disposition') || ''
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(cd)
  const plain = /filename="([^"]+)"|filename=([^;]+)/i.exec(cd)
  const filename = star ? decodeURIComponent(star[1].replace(/^["']|["';]+$/g, '')) : (plain?.[1] || plain?.[2] || '').trim()
  return { blob, filename: filename || fallbackName, sizeBytes: blob.size }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 快照键 → app_configs 键；未列出的键视为本机设置 */
const CONFIG_KEYS = {
  registrationOpen: 'registration_open',
  practiceIntervals: 'practice_intervals',
  maxTagsPerEntry: 'max_tags_per_entry',
  uploadMaxMb: 'upload_max_mb',
  backupVersion: 'backup_version',
  cacheRetentionDays: 'cache_retention_days',
}

/** app_configs 的 value 列是字符串：数组必须逗号连接，不能落 JSON 字面量 */
function configValue(v) {
  return Array.isArray(v) ? v.join(',') : String(v)
}

/**
 * E09 只收 multipart 的 jpg/png/webp。录入链路里图片可能是 File（相册/拍照）
 * 也可能是画布压缩后的 dataURL，统一成 [Blob, 文件名] 再交给 FormData。
 */
function toUploadPart(input, fileName) {
  if (input instanceof Blob) return [input, fileName]
  const [meta = '', payload = ''] = String(input).split(',')
  const mime = (/^data:([^;]+)/.exec(meta) || [])[1] || 'image/jpeg'
  const bin = atob(payload)
  const buf = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i)
  const ext = { 'image/png': 'png', 'image/webp': 'webp' }[mime] || 'jpg'
  return [new Blob([buf], { type: mime }), fileName.replace(/\.[^.]*$/, `.${ext}`)]
}

// 页面有时传后端 cuid（登录态 user.id），有时传快照整数 id；统一解析成本地 id
function localUserId(id) {
  if (id === undefined || id === null || id === '') return null
  const key = String(id)
  if (/^\d+$/.test(key)) return Number(key)
  const mapped = state._alias?.users?.byRid?.[key]
  if (mapped) return mapped
  return state.users.find((u) => u.rid === key)?.id ?? null
}

// 导出操作 API
const store = {
  // ---- 门面控制（ENG-002 §7）----
  hydrate,
  resetSnapshot,
  mutate,
  requireOnline,
  getSnapshotMeta,
  getVersion,
  getEpoch,
  subscribe,
  alias,
  /** 服务端 id：写请求前把页面传入的整数 id 换成 cuid */
  rid: (collection, id) => alias.remoteId(collection, id),
  /** 快照是否已从后端灌入（未灌入时页面走既有 loading / 缓存兜底） */
  isHydrated: () => snapshotMeta.status === 'ready' || snapshotMeta.status === 'partial',
  isHydrating: () => snapshotMeta.status === 'hydrating',
  /** hydrate 灌入的当前用户（E01 / /auth/session），未登录或未灌入时为 null */
  getMe: () => state.me,
  /** 复习间隔档位（天）：页面「第 N 轮 / 间隔 M 天」文案与服务端排期同源 */
  reviewIntervals: REVIEW_INTERVALS,

  // ---- 用户 ----
  getUsers: () => state.users,
  // 用户名/邮箱查重与查找：统一小写归一，保证大小写不敏感（BUG-20261012-01 / TC-005）
  getUserByUsername: (username) => {
    const key = String(username || '').trim().toLowerCase()
    return state.users.find(u => String(u.username).toLowerCase() === key)
  },
  getUserById: (id) => state.users.find(u => u.id === id),
  getUserByRid: (rid) => state.users.find(u => u.rid === rid),

  /** E72 用户检索（管理员域）：条件由服务端过滤，结果整体替换快照用户表。纯读，不等快照灌完 */
  refreshUsers: async ({ q = '', role = '', status = '' } = {}) => {
    const query = {}
    if (q) query.q = q
    if (role) query.role = code('role', role)
    if (status) query.status = status
    const { rows } = await fetchAllPages('/admin/users', query)
    const items = rows.map((u) => M.mapUser(u, ctx))
    await mutate(null, async () => ({ items }), { optimistic: false, confirm: (r, s) => { s.users = r.items } })
    return items
  },

  /** E73 启用/停用：超管保护由服务端裁决，门面只转述错误 */
  setUserStatus: async (id, isActive) => {
    requireOnline('users')
    const rid = alias.remoteId('users', id)
    if (!rid) throw new Error('用户尚未同步，请刷新后重试')
    const patch = { isActive: !!isActive, status: label('userStatus', String(!!isActive)) }
    return patchRow('users', id, () => http.patch(`/admin/users/${rid}/status`, { isActive: patch.isActive }, { idempotencyKey: idem('user-status') }), null, patch)
  },

  toggleUserStatus: async (id) => {
    const u = state.users.find((x) => x.id === Number(id))
    if (!u) throw new Error('用户不存在')
    return store.setUserStatus(id, !u.isActive)
  },

  /** E74 删除用户（级联由服务端处理，本地整行摘除） */
  removeUser: (id) => {
    requireOnline('users')
    const rid = alias.remoteId('users', id)
    if (!rid) return Promise.reject(new Error('用户尚未同步，请刷新后重试'))
    return removeRow('users', id, () => http.delete(`/admin/users/${encodeURIComponent(rid)}`))
  },

  /** E01 自助注册（受服务端注册开关） */
  register: async ({ email, password, confirmPassword, name, stage, enrollYear } = {}) => {
    const body = { email, password }
    if (confirmPassword !== undefined) body.confirmPassword = confirmPassword
    if (name) body.name = name
    if (stage) body.stage = code('stage', stage)
    if (enrollYear !== undefined && enrollYear !== null && enrollYear !== '') body.enrollYear = Number(enrollYear)
    return http.post('/auth/register', body, { idempotencyKey: idem('register') })
  },

  // ---- 错题本 ----
  getNotebooks: () => state.notebooks,
  getNotebook: (id) => state.notebooks.find(n => n.id === Number(id)),
  addNotebook: async (name, desc = '') => {
    requireOnline('notebooks')
    const body = { name: String(name).trim(), description: desc || undefined }
    const idx = state.notebooks.length
    const placeholder = {
      id: nextId(state.notebooks), name: body.name, desc: desc || '', count: 0,
      date: todayStr(), color: M.NB_PALETTE[idx % M.NB_PALETTE.length],
    }
    return createRow('notebooks', placeholder, () => http.post('/notebooks', body), (r, c) => M.mapNotebook(r, c, idx))
  },
  renameNotebook: (id, name) => {
    requireOnline('notebooks')
    const rid = alias.remoteId('notebooks', id)
    const patch = { name: String(name).trim() }
    return patchRow('notebooks', id, () => http.patch(`/notebooks/${rid}`, { name: patch.name }), M.mapNotebook, patch)
  },
  deleteNotebook: (id) => {
    requireOnline('notebooks')
    const rid = alias.remoteId('notebooks', id)
    return removeRow('notebooks', id, () => http.delete(`/notebooks/${rid}`))
  },
  incNotebookCount: (id, delta = 1) => {
    // 服务端 E18/E21 自己维护 entry_count，本地只做即时回显（写透成功后由服务端行覆盖）
    const nb = state.notebooks.find((n) => n.id === Number(id))
    if (nb) { nb.count = Math.max(0, nb.count + delta); save() }
  },

  // ---- 错题 ----
  getQuestions: (notebookId) => {
    if (notebookId) return state.questions.filter(q => q.notebookId === Number(notebookId))
    return state.questions
  },
  getQuestion: (id) => state.questions.find(q => q.id === Number(id)),
  addQuestion: async (q) => {
    requireOnline('questions')
    const nbRid = alias.remoteId('notebooks', q.notebookId)
    if (!nbRid) throw new Error('错题本尚未同步，请刷新后重试')
    const nbLocalId = Number(q.notebookId)
    const placeholder = {
      id: nextId(state.questions), ...entryPayload(q),
      notebookId: nbLocalId, tags: (q.tags || []).slice(), images: (q.images || []).slice(),
      title: q.title || '', question: q.question || '', status: q.status || q.mastery || '新题',
      date: todayStr(), nextReview: '', count: 0,
    }
    const row = await createRow('questions', placeholder, async () => {
      const body = {
        ...entryPayload(q),
        tagIds: await resolveTagIds(q.tags),
        imageIds: await uploadImages(q.images),
      }
      return http.post(`/notebooks/${nbRid}/entries`, body, { idempotencyKey: idem('entry') })
    }, M.mapEntry)
    store.incNotebookCount(nbLocalId, 1)
    return row
  },
  updateQuestion: async (id, patch) => {
    requireOnline('questions')
    const rid = alias.remoteId('questions', id)
    const merged = { ...(state.questions.find((x) => x.id === Number(id)) || {}), ...(patch || {}) }
    const body = entryPayload(merged)
    if (patch && patch.tags !== undefined) body.tagIds = await resolveTagIds(patch.tags)
    if (patch && patch.images !== undefined) body.imageIds = await uploadImages(patch.images)
    await patchRow('questions', id, () => http.patch(`/entries/${rid}`, body), M.mapEntry, patch)
    return state.questions.find((x) => x.id === Number(id))
  },
  deleteQuestion: (id) => {
    requireOnline('questions')
    const rid = alias.remoteId('questions', id)
    const q = state.questions.find((x) => x.id === Number(id))
    return removeRow('questions', id, () => http.delete(`/entries/${rid}`)).then(() => {
      if (q) store.incNotebookCount(q.notebookId, -1)
    })
  },
  /** E22 批量删除：一次请求，成功后按服务端权威 deleted 数同步错题本计数 */
  deleteQuestions: async (ids) => {
    requireOnline('questions')
    const localIds = (ids || []).map((x) => Number(x))
    const rids = localIds.map((x) => alias.remoteId('questions', x)).filter(Boolean)
    if (!rids.length) return 0
    await mutate(
      null,
      () => http.post('/entries/batch-delete', { entryIds: rids }),
      { optimistic: false },
    )
    const removed = state.questions.filter((x) => localIds.includes(x.id))
    state.questions = state.questions.filter((x) => !localIds.includes(x.id))
    const byNb = {}
    removed.forEach((q) => { byNb[q.notebookId] = (byNb[q.notebookId] || 0) + 1 })
    Object.entries(byNb).forEach(([nb, n]) => store.incNotebookCount(nb, -n))
    refreshRefs()
    bump()
    save()
    return removed.length
  },

  /** E23 AI 重解：不落库，只回一份新解析供用户决定是否采用 */
  regenerateAnalysis: (id) => {
    requireOnline('questions')
    const rid = alias.remoteId('questions', id)
    return http.post(`/entries/${rid}/regenerate`, {})
  },

  // ---- 录入链路：图片上传 + 单题分析（E09 / E25）----
  /** E09 单图上传：File / Blob / dataURL 都收，返回 { imageId, sha256, url } */
  uploadImage: async (input, { fileName = 'capture.jpg' } = {}) => {
    requireOnline('uploads')
    const form = new FormData()
    const [blob, name] = toUploadPart(input, fileName)
    form.append('file', blob, name)
    return http.upload('/uploads', form, { timeout: 60000 })
  },

  /** E25 单题分析：服务端按图片 sha256 命中缓存，force 强刷；结果只回给页面，不入快照 */
  analyzeImage: (imageId, { force = false, feature = 'GENERAL' } = {}) => {
    requireOnline('analyze')
    return http.post('/analyze', { imageId, force, feature }, { timeout: 60000 })
  },

  // ---- 知识点 / 标签（E26–E30）----
  getKnowledge: () => state.knowledge,
  getTags: () => state.tags,
  /** 标签树按名找行（含子层），供补全与冲突提示复用 */
  findTag: (name) => findTagByName(name),
  addTag: async (name, parentId = null, subject = null) => {
    requireOnline('tags')
    const body = {
      name: String(name).trim(),
      parentId: parentId ? alias.remoteId('tags', parentId) : undefined,
      subject: subject || undefined,
    }
    await mutate(null, () => http.post('/tags', body), { optimistic: false })
    await refreshTags()
  },
  renameTag: async (id, name) => {
    requireOnline('tags')
    const rid = alias.remoteId('tags', id)
    await mutate(null, () => http.patch(`/tags/${rid}`, { name: String(name).trim() }), { optimistic: false })
    await refreshTags()
  },
  deleteTag: async (id) => {
    requireOnline('tags')
    const rid = alias.remoteId('tags', id)
    await mutate(null, () => http.delete(`/tags/${rid}`), { optimistic: false })
    await refreshTags()
  },
  /** E30 中文 + 拼音前缀补全 */
  completeTags: (q) => http.get('/tags/complete', { q }),

  // ---- AI 配置 ----
  getAIConfig: () => state.aiConfig,
  updateAIConfig: async (patch) => {
    requireOnline('aiConfig')
    const item = { feature: 'GENERAL' }
    for (const k of ['provider', 'endpoint', 'model', 'timeout']) {
      if (patch[k] !== undefined) item[k] = patch[k]
    }
    // 掩码串（•/​*）是展示值而非用户输入，不能当新 Key 提交
    if (patch.apiKey !== undefined && !/^[*•\s]+$/.test(String(patch.apiKey))) item.apiKey = patch.apiKey
    await mutate(
      (s) => { s.aiConfig = { ...s.aiConfig, ...patch } },
      () => http.patch('/admin/ai-config', { items: [item] }),
      {
        confirm: (rows, s) => {
          const row = (rows || []).find((r) => r.feature === 'GENERAL') || (rows || [])[0]
          if (row) s.aiConfig = { ...s.aiConfig, ...M.mapAiConfigRow(row, s.aiConfig) }
        },
      },
    )
    return state.aiConfig
  },
  /** E67 连通性测试：失败也返回 {ok:false,error}，页面不必 try/catch */
  testAIConnection: async () => {
    requireOnline('aiConfig')
    try {
      const r = await http.post('/admin/ai-config/test', { feature: 'GENERAL' })
      return { ok: !!r.ok, latency: r.latencyMs ?? 0, error: '' }
    } catch (e) {
      return { ok: false, latency: 0, error: e.message }
    }
  },

  // ---- 系统配置 ----
  getSystemConfig: () => state.systemConfig,
  setRegistrationOpen: (open) => {
    state.systemConfig.registrationOpen = !!open
    save()
    return state.systemConfig.registrationOpen
  },

  // ---- 本地 mock 账号维护（离线降级登录/注册路径使用） ----
  addUser: (user) => {
    const u = { id: nextId(state.users), firstLogin: true, status: '正常', lastActive: new Date().toISOString().slice(0, 10), ...user }
    state.users.push(u)
    save()
    return u
  },
  updateUser: (id, patch) => {
    const idx = state.users.findIndex(u => u.id === id)
    if (idx === -1) return null
    state.users[idx] = { ...state.users[idx], ...patch }
    save()
    return state.users[idx]
  },
  incLoginAttempts: (username) => {
    state.loginAttempts[username] = (state.loginAttempts[username] || 0) + 1
    save()
    return state.loginAttempts[username]
  },
  resetLoginAttempts: (username) => {
    delete state.loginAttempts[username]
    save()
  },

  // ---- 班级 ----
  getClasses: () => state.classes,
  getClass: (id) => state.classes.find(c => c.id === Number(id)),
  /** 学生所属班级（清单 77/79/106 取作业范围） */
  getClassesForStudent: (studentId) => {
    const localId = localUserId(studentId)
    return localId == null ? [] : state.classes.filter((c) => (c.members || []).includes(localId))
  },
  /** 班级在册学生（停用账号仍计入名单） */
  getClassStudents: (classId) => {
    const cls = store.getClass(classId) || state.classes[0]
    if (!cls) return []
    return (cls.members || []).map((id) => store.getUserById(id)).filter((u) => u && u.role === 'student')
  },
  addClass: (name, extra = {}) => {
    requireOnline('classes')
    const body = { name: String(name).trim(), ...extra }
    const placeholder = {
      id: nextId(state.classes), name: body.name, code: '', teacher: '', teacherId: null,
      studentCount: 0, members: [], memberRows: [], status: 'ACTIVE', myRole: 'TEACHER',
      createdAt: todayStr(), subject: body.subject || '', grade: body.grade || '',
    }
    return createRow('classes', placeholder, () => http.post('/classes', body), M.mapClass)
  },
  regenerateClassCode: (id) => {
    requireOnline('classes')
    const rid = alias.remoteId('classes', id)
    const localId = Number(id)
    return mutate(
      null,
      () => http.post(`/classes/${rid}/code/regenerate`),
      { optimistic: false, confirm: (r, s) => {
        const cls = s.classes.find((c) => c.id === localId)
        if (cls) cls.code = r.code
      } },
    ).then(() => state.classes.find((c) => c.id === localId) || null)
  },
  removeMember: (classId, memberId) => {
    requireOnline('classes')
    const classRid = alias.remoteId('classes', classId)
    const memberRid = alias.remoteId('users', memberId)
    const clsRid = Number(classId)
    return mutate(
      (s) => {
        const cls = s.classes.find((c) => c.id === clsRid)
        if (!cls) return
        cls.members = (cls.members || []).filter((m) => m !== Number(memberId))
        cls.memberRows = (cls.memberRows || []).filter((m) => m.id !== Number(memberId))
        cls.studentCount = cls.members.length
      },
      () => http.delete(`/classes/${classRid}/members/${memberRid}`),
    )
  },

  // ---- 作业 ----
  getAssignments: () => state.assignments,
  getAssignment: (id) => state.assignments.find(a => a.id === Number(id))
    || state.assignmentViews.find(v => v.id === Number(id))
    || null,
  addAssignment: (a) => {
    requireOnline('assignments')
    const classRid = alias.remoteId('classes', a.classId)
    const body = {
      title: String(a.title || '').trim(),
      subject: code('subject', a.subject) || 'GENERAL',
      classIds: classRid ? [classRid] : [],
      deadline: isoDay(a.deadline) || todayStr(),
      deadlineTime: a.deadlineTime || '23:59',
      description: a.description || undefined,
      requirement: a.requirement || undefined,
      allowResubmit: !!a.allowResubmit,
    }
    const placeholder = {
      id: nextId(state.assignments), title: body.title, subject: a.subject, classId: a.classId ? Number(a.classId) : null,
      classNames: [], questions: [], questionCount: 0, deadline: body.deadline, deadlineTime: body.deadlineTime,
      status: '进行中', submitted: 0, total: a.total || 0, teacher: '', allowResubmit: body.allowResubmit,
      createdAt: todayStr(),
    }
    return createRow('assignments', placeholder, () => http.post('/assignments', body), M.mapAssignment)
  },
  /** 作业截止时间（含时点，缺省 23:59） */
  getAssignmentDeadline: (a) => {
    const day = parseDay(a?.deadline)
    if (!day) return null
    const m = String(a.deadlineTime || '23:59').match(/(\d{1,2}):(\d{2})/)
    if (m) day.setHours(Number(m[1]), Number(m[2]), 0, 0)
    return day
  },

  /** 班级维度提交进度（清单 79 作业提交率） */
  getAssignmentStats: (a) => {
    const students = store.getClassStudents(a.classId)
    const memberIds = new Set(students.map((s) => s.id))
    // 只统计当前在册学生：移出班级/其他班学生的历史提交不能计入本班提交率
    const rows = state.submissions.filter((s) => s.assignmentId === a.id && (!memberIds.size || memberIds.has(s.studentId)))
    const graded = rows.filter((s) => s.status === '已批改').length
    const total = students.length || a.total || rows.length || 0
    const submitted = Math.min(rows.length, total)
    const rate = total ? Math.min(100, Math.round((submitted / total) * 1000) / 10) : 0
    return {
      total,
      submitted,
      unsubmitted: Math.max(0, total - submitted),
      late: rows.filter((s) => s.late).length,
      graded,
      pending: Math.max(0, submitted - graded),
      rate,
      avgScore: rows.filter((s) => s.score != null).length
        ? Math.round(rows.reduce((sum, s) => sum + (s.score || 0), 0) / rows.filter((s) => s.score != null).length * 10) / 10
        : null,
    }
  },

  // ============================================================
  // 作业提交（清单 77 学生作业列表 / 78 提交作业）
  // ============================================================
  getSubmissions: ({ assignmentId, studentId } = {}) => {
    let rows = state.submissions.slice()
    if (assignmentId) rows = rows.filter((s) => s.assignmentId === Number(assignmentId))
    if (studentId) rows = rows.filter((s) => s.studentId === Number(studentId))
    return rows.sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1))
  },

  getSubmission: (assignmentId, studentId) => {
    const sid = localUserId(studentId)
    return state.submissions.find((s) => s.assignmentId === Number(assignmentId) && s.studentId === sid) || null
  },

  /**
   * 学生视角作业状态：待提交 / 已提交 / 已批改 / 迟交
   * 迟交含两种情形——超期后补交、超期仍未交（missing）。
   */
  getStudentAssignmentView: (a, studentId) => {
    const sub = store.getSubmission(a.id, studentId)
    const deadline = store.getAssignmentDeadline(a)
    const past = !!deadline && deadline.getTime() <= Date.now()
    let status
    if (sub) status = sub.status === '已批改' ? '已批改' : (sub.late ? '迟交' : '已提交')
    else status = past ? '迟交' : '待提交'
    const daysLeft = deadline ? Math.ceil((deadline.getTime() - Date.now()) / 86400000) : null
    return {
      ...a,
      submission: sub,
      status,
      late: !!sub?.late,
      missing: !sub && past,
      past,
      daysLeft,
      deadlineText: `${a.deadline} ${a.deadlineTime || '23:59'}`,
      graded: sub?.status === '已批改',
      editable: !sub || (!!a.allowResubmit && sub.status !== '已批改'),
    }
  },

  /** 学生作业列表（清单 77：按截止时间倒序，未提交在前由页面排序） */
  getStudentAssignments: (studentId) => {
    // 学生端的权威来源是 E97 /me/assignments 派生视图；state.assignments 只给教师灌
    if (state.assignmentViews?.length) {
      return state.assignmentViews
        .slice()
        .sort((a, b) => (a.deadlineText > b.deadlineText ? -1 : 1))
    }
    const classIds = store.getClassesForStudent(studentId).map((c) => c.id)
    return state.assignments
      .filter((a) => classIds.includes(a.classId))
      .map((a) => store.getStudentAssignmentView(a, studentId))
      .sort((a, b) => (a.deadline > b.deadline ? -1 : 1))
  },

  /**
   * 提交作业（清单 78）：E99 multipart + 幂等键。
   * 迟交判定、重交许可、已批改拦截一律由服务端裁决，门面只搬数据并回写快照。
   */
  submitAssignment: async ({ assignmentId, text = '', images = [] }) => {
    requireOnline('assignments')
    const rid = alias.remoteId('assignments', assignmentId)
    if (!rid) throw new Error('作业不存在')
    const localId = Number(assignmentId)
    const form = new FormData()
    form.append('text', String(text || '').trim())
    for (const img of images) {
      const file = img.file || dataUrlFile(img.url, img.name)
      if (file) form.append('images', file)
    }
    let row = null
    await mutate(
      null,
      () => http.upload(`/assignments/${rid}/submissions`, form, { idempotencyKey: idem('submission') }),
      {
        optimistic: false,
        confirm: (r) => {
          row = M.mapSubmission({ ...r, assignmentId: r.assignment?.id || rid }, ctx)
          const i = state.submissions.findIndex((s) => s.rid === row.rid)
          if (i >= 0) state.submissions[i] = row
          else state.submissions.unshift(row)
          const a = state.assignments.find((x) => x.id === localId)
          if (a) a.submitted = state.submissions.filter((s) => s.assignmentId === localId).length
        },
      },
    )
    return { submission: row, late: !!row?.late, assignment: store.getAssignment(localId) }
  },

  /** 批改结果与逐题批注（清单 77 学生查看成绩入口；批改动作属清单 80/81） */
  getSubmissionDetail: (submissionId) => state.submissions.find((s) => s.id === Number(submissionId)) || null,

  /**
   * E102 学生查看自己的批改结果：E97 列表只带摘要，评语与逐题批注要回源详情。
   * 返回 { assignment, submission }，submission 为完整映射行。
   */
  getAssignmentResult: async (assignmentId) => {
    const view = state.assignmentViews.find((v) => v.id === Number(assignmentId))
    const rid = alias.remoteId('assignments', assignmentId) || view?.rid || null
    if (!rid) throw new Error('作业不存在')
    const r = await http.get(`/assignments/${rid}/my-result`)
    return { assignment: r.assignment || null, submission: r.submission ? M.mapSubmission(r.submission, ctx) : null }
  },

  /**
   * E101 教师批改：score 必须 0–100 整数，逐题 verdict 只认 CORRECT/WRONG，
   * 合法性全部由服务端校验，门面只回写权威行。
   */
  gradeSubmission: async ({ assignmentId, studentId, score, comment = '', items = [] } = {}) => {
    requireOnline('submissions')
    const aRid = alias.remoteId('assignments', assignmentId)
    const sRid = alias.remoteId('users', studentId)
    if (!aRid || !sRid) throw new Error('作业或学生尚未同步，请刷新后重试')
    const body = {
      score: Number(score),
      comment: comment || null,
      items: items
        .filter((it) => it?.questionId && it.verdict)
        .map((it) => ({ questionId: it.questionId, verdict: code('practiceResult', it.verdict) || it.verdict, comment: it.comment || null })),
    }
    let row = null
    await mutate(null, () => http.post(`/assignments/${aRid}/submissions/${sRid}/grade`, body, { idempotencyKey: idem('grade') }), {
      optimistic: false,
      confirm: (r) => {
        row = M.mapSubmission(r, ctx)
        const i = state.submissions.findIndex((s) => s.rid === row.rid)
        if (i >= 0) state.submissions[i] = row
        else state.submissions.unshift(row)
        const a = state.assignments.find((x) => x.id === Number(assignmentId))
        if (a) a.graded = state.submissions.filter((s) => s.assignmentId === Number(assignmentId) && s.status === '已批改').length
      },
    })
    return row
  },

  // ============================================================
  // 学习快照（清单 79 教学概览 / 104 家长学习统计）
  // 有服务端聚合（E88/E111）就用服务端；只有当前登录学生本人没有聚合时才按本地集合现算。
  // ============================================================
  getStudentLearnSnapshot: (studentId) => {
    const id = Number(studentId)
    const server = serverStudentSnapshot(id)
    if (server) return server
    const user = store.getUserById(id)
    const cls = store.getClassesForStudent(id)[0] || store.getClass(1)
    const base = {
      studentId: id,
      name: user?.name || `学生 #${id}`,
      status: user?.status || '正常',
      className: cls?.name || '未分班',
      classId: cls?.id || null,
    }
    const normalize = (raw) => {
      const masteredRate = raw.totalEntries ? Math.round((raw.masteredCount / raw.totalEntries) * 1000) / 10 : 0
      const practiceAccuracy = raw.practice.total ? Math.round((raw.practice.right / raw.practice.total) * 1000) / 10 : 0
      const weekRate = raw.review.weekTotal ? Math.round((raw.review.weekDone / raw.review.weekTotal) * 1000) / 10 : 0
      return {
        ...raw,
        masteredRate,
        practice: { ...raw.practice, accuracy: `${practiceAccuracy}%`, practiceAccuracy },
        review: { ...raw.review, weekRate, weekRateText: `${weekRate}%` },
        subjects: raw.subjects.map((s) => ({ ...s, rate: s.total ? Math.round((s.mastered / s.total) * 100) : 0 })),
        weakTopics: raw.weakTopics.map((w) => ({ ...w, rate: w.total ? Math.round((w.wrong / w.total) * 100) : 0 })),
      }
    }

    if (id === (state.me?.id ?? LOCAL_STUDENT_ID)) {
      const qs = state.questions
      const bySubject = {}
      qs.forEach((q) => {
        bySubject[q.subject] = bySubject[q.subject] || { subject: q.subject, total: 0, mastered: 0 }
        bySubject[q.subject].total++
        if (q.mastery === '已掌握') bySubject[q.subject].mastered++
      })
      const byTopic = {}
      qs.filter((q) => q.mastery !== '已掌握').forEach((q) => {
        const topic = (q.tags && q.tags[0]) || '综合'
        byTopic[topic] = byTopic[topic] || { topic, total: 0, wrong: 0 }
        byTopic[topic].total++
        byTopic[topic].wrong++
      })
      const logs = state.reviewLogs.filter((l) => diffDays(l.date, new Date()) <= 7)
      const plan = store.getReviewPlan()
      const trend = []
      for (let i = 13; i >= 0; i--) {
        const day = addDays(new Date(), -i)
        trend.push({
          date: day,
          entries: qs.filter((q) => q.date === day).length,
          mastered: state.reviewLogs.filter((l) => l.date === day && l.masteryAfter === '已掌握').length,
        })
      }
      const records = state.practiceRecords
      return normalize({
        ...base,
        totalEntries: qs.length,
        masteredCount: qs.filter((q) => q.mastery === '已掌握').length,
        subjects: Object.values(bySubject).sort((a, b) => b.total - a.total),
        practice: { total: records.length, right: records.filter((r) => r.result === '正确').length },
        review: {
          dueToday: plan.filter((p) => p.dueToday).length,
          overdue: plan.filter((p) => p.overdue).length,
          weekDone: logs.length,
          weekTotal: logs.length + plan.filter((p) => { const d = diffDays(new Date(), p.dueDate); return d >= 0 && d <= 7 }).length,
        },
        weakTopics: Object.values(byTopic).sort((a, b) => b.wrong - a.wrong),
        trend,
      })
    }

    const snap = state.studentSnapshots.find((s) => s.studentId === id)
    if (!snap) return normalize({ ...base, totalEntries: 0, masteredCount: 0, subjects: [], practice: { total: 0, right: 0 }, review: { dueToday: 0, overdue: 0, weekTotal: 0, weekDone: 0 }, weakTopics: [], trend: [] })
    // 趋势取服务端 14 天序列；没有就留空，不再用伪随机数造演示曲线
    const trend = (snap.trend14 || []).map((t) => ({ date: t.date, entries: t.count ?? 0, mastered: t.mastered ?? 0 }))
    return normalize({
      ...base,
      totalEntries: snap.totalEntries,
      masteredCount: snap.masteredCount,
      subjects: snap.subjects.map(([subject, total, mastered]) => ({ subject, total, mastered })),
      practice: { total: snap.practiceTotal, right: snap.practiceRight },
      review: { ...snap.review },
      weakTopics: snap.weak.map(([topic, total, wrong]) => ({ topic, total, wrong })),
      trend,
    })
  },

  /** 教学概览聚合（清单 79）：卡片与薄弱点取 E89，排名取逐生 E88 聚合 */
  getTeachingStats: (classId) => {
    const cls = classId ? store.getClass(classId) : (store.getClass(1) || state.classes[0])
    const students = cls ? store.getClassStudents(cls.id) : []
    const snapshots = students.map((u) => store.getStudentLearnSnapshot(u.id))
    const assignments = state.assignments.filter((a) => !cls || a.classId === cls.id)
    const rows = assignments.map((a) => ({ ...a, stats: store.getAssignmentStats(a) }))
    const overview = cls?.rid ? state.classOverviews?.[cls.rid] : null
    if (overview) {
      return {
        class: cls,
        classCount: overview.classCount,
        studentCount: overview.studentCount || students.length,
        totalEntries: overview.totalEntries,
        masteredCount: overview.masteredCount,
        masteredRate: overview.masteredRate,
        submissionRate: overview.submissionRate,
        pendingGrading: overview.pendingGrading,
        lateCount: overview.lateCount,
        ranking: snapshots.slice().sort((a, b) => b.masteredRate - a.masteredRate),
        weakTopics: overview.weakTopics
          .map((w) => ({ ...w, rate: w.total ? Math.round((w.wrong / w.total) * 100) : 0 }))
          .sort((a, b) => b.wrong - a.wrong)
          .slice(0, 5),
        assignments: rows.sort((a, b) => (a.deadline > b.deadline ? 1 : -1)),
      }
    }
    const topicAgg = {}
    snapshots.forEach((s) => s.weakTopics.forEach((w) => {
      topicAgg[w.topic] = topicAgg[w.topic] || { topic: w.topic, total: 0, wrong: 0 }
      topicAgg[w.topic].total += w.total
      topicAgg[w.topic].wrong += w.wrong
    }))
    const memberIds = new Set(students.map((s) => s.id))
    const classSubmissions = state.submissions.filter((s) => assignments.some((a) => a.id === s.assignmentId)
      && (!memberIds.size || memberIds.has(s.studentId)))
    const totalEntries = snapshots.reduce((sum, s) => sum + s.totalEntries, 0)
    const totalMastered = snapshots.reduce((sum, s) => sum + s.masteredCount, 0)
    const submittedTotal = rows.reduce((sum, r) => sum + r.stats.submitted, 0)
    const expectedTotal = rows.reduce((sum, r) => sum + r.stats.total, 0)
    return {
      class: cls,
      classCount: state.classes.length,
      studentCount: students.length,
      totalEntries,
      masteredCount: totalMastered,
      masteredRate: totalEntries ? Math.round((totalMastered / totalEntries) * 1000) / 10 : 0,
      submissionRate: expectedTotal ? Math.min(100, Math.round((submittedTotal / expectedTotal) * 1000) / 10) : 0,
      pendingGrading: classSubmissions.filter((s) => s.status !== '已批改').length,
      lateCount: classSubmissions.filter((s) => s.late).length,
      ranking: snapshots.slice().sort((a, b) => b.masteredRate - a.masteredRate),
      weakTopics: Object.values(topicAgg)
        .map((t) => ({ ...t, rate: t.total ? Math.round((t.wrong / t.total) * 100) : 0 }))
        .sort((a, b) => b.wrong - a.wrong)
        .slice(0, 5),
      assignments: rows.sort((a, b) => (a.deadline > b.deadline ? 1 : -1)),
    }
  },

  /** 按学生钻取（清单 79） */
  getStudentTeachingDetail: (studentId) => {
    const snapshot = store.getStudentLearnSnapshot(studentId)
    const submissions = store.getSubmissions({ studentId: Number(studentId) }).map((s) => {
      const a = store.getAssignment(s.assignmentId)
      return { ...s, assignmentTitle: a?.title || '已删除的作业', subject: a?.subject || '综合', deadline: a?.deadline || '—' }
    })
    return {
      ...snapshot,
      submissions,
      submittedCount: submissions.length,
      gradedCount: submissions.filter((s) => s.status === '已批改').length,
      lateCount: submissions.filter((s) => s.late).length,
      avgScore: submissions.filter((s) => s.score != null).length
        ? Math.round(submissions.filter((s) => s.score != null).reduce((sum, s) => sum + s.score, 0) / submissions.filter((s) => s.score != null).length * 10) / 10
        : null,
    }
  },

  // ============================================================
  // 家长只读查看（清单 104 学习统计 / 105 复习进度 / 106 作业情况）
  // ============================================================
  /**
   * 家长可查看的孩子列表：优先服务端绑定（E106/E110），学生本人视角才读本地绑定申请。
   * childName 与 name 同一来源：孩子切换按钮用 childName（E110 行只有 name），
   * 缺它就是空按钮、页面标题只剩「的作业情况」（TC-499 / LQR-05）。
   */
  getParentChildren: () => {
    if (state.parentChildren?.length) {
      return state.parentChildren.map((c) => {
        const childId = c.childId ?? c.id
        return { ...c, childId, childName: c.name || c.childName || '', user: store.getUserById(childId) || null }
      })
    }
    return state.parentBindings
      .map((b) => ({ ...b, childName: b.childName || b.user?.name || '', user: store.getUserById(b.childId) }))
      .filter((b) => b.user)
  },

  /** 家长侧单个孩子行：页面标题 / 孩子名一律取这里（state.users 只对教师与管理员灌） */
  getParentChild: (childId) => store.getParentChildren().find((c) => c.childId === Number(childId)) || null,

  /** 104 学习统计：在快照基础上补趋势 */
  getChildLearningStats: (childId) => store.getStudentLearnSnapshot(childId),

  /** 105 复习进度：日历与完成率一律取 E112，只有当前登录学生允许按本地集合算 */
  getChildReviewProgress: (childId) => {
    const snapshot = store.getStudentLearnSnapshot(childId)
    const rid = alias.remoteId('users', childId)
    const server = rid ? state.childReviewProgress?.[rid] : null
    if (server) return { ...server, snapshot }
    const now = new Date()
    const year = now.getFullYear()
    const month = now.getMonth()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const today = todayStr()
    const self = Number(childId) === (state.me?.id ?? LOCAL_STUDENT_ID)
    const cells = []
    for (let day = 1; day <= daysInMonth; day++) {
      const date = `${year}.${pad(month + 1)}.${pad(day)}`
      let due = 0
      let done = 0
      if (self) {
        due = state.questions.filter((q) => q.mastery !== '已掌握' && q.nextReview === date).length
        done = state.reviewLogs.filter((l) => l.date === date).length
      }
      cells.push({ date, day, due, done, isToday: date === today, isPast: date < today })
    }
    // 近 7 天（含今日）用于完成率，未来 7 天用于待办预告
    const weekCells = cells.filter((c) => { const past = diffDays(c.date, now); return past >= 0 && past <= 6 })
    const upcoming = cells.filter((c) => !c.isPast && !c.isToday && diffDays(today, c.date) <= 7)
    const weekDone = weekCells.reduce((sum, c) => sum + c.done, 0)
    const weekDue = weekCells.reduce((sum, c) => sum + c.due, 0)
    const weekRate = weekDue ? Math.round((weekDone / weekDue) * 1000) / 10 : 0
    return {
      snapshot,
      year,
      monthNumber: month + 1,
      firstWeekday: new Date(year, month, 1).getDay(),
      daysInMonth,
      cells,
      dueToday: snapshot.review.dueToday,
      overdue: snapshot.review.overdue,
      weekDone,
      weekDue,
      weekRate,
      weekRateText: `${weekRate}%`,
      upcomingCount: upcoming.reduce((sum, c) => sum + c.due, 0),
      upcomingDays: upcoming.length,
      weakTopics: snapshot.weakTopics.slice(0, 6),
    }
  },

  /** 106 作业情况：服务端 E113 汇总优先，本地只当无网络时的兜底 */
  getChildHomework: (childId, subject) => {
    const rid = alias.remoteId('users', childId)
    const server = rid ? state.childHomework?.[rid] : null
    if (server) {
      const rows = subject && subject !== '全部' ? server.rows.filter((r) => r.subject === subject) : server.rows
      return { rows, subjects: server.subjects, summary: server.summary }
    }
    const rows = store.getStudentAssignments(Number(childId))
    const subjects = [...new Set(rows.map((r) => r.subject).filter(Boolean))]
    const filtered = subject && subject !== '全部' ? rows.filter((r) => r.subject === subject) : rows
    return {
      rows: filtered,
      subjects,
      summary: {
        total: rows.length,
        submitted: rows.filter((r) => r.submission).length,
        graded: rows.filter((r) => r.status === '已批改').length,
        late: rows.filter((r) => r.late || r.missing).length,
        avgScore: (() => {
          const scored = rows.filter((r) => r.submission?.score != null)
          return scored.length ? Math.round(scored.reduce((sum, r) => sum + r.submission.score, 0) / scored.length * 10) / 10 : null
        })(),
      },
    }
  },

  // ---- 家长绑定 ----
  /**
   * 家长视角的绑定列表：已确认的来自 E110 孩子行（服务端只下发 CONFIRMED），
   * 待确认的是本地刚发起的申请（E106 返回 PENDING，学生确认前服务端不会下发）。
   */
  getParentBindings: () => {
    const confirmed = (state.parentChildren || []).map((c) => ({
      id: c.bindingId ?? c.id,
      rid: alias.remoteId('parentBindings', c.bindingId),
      childId: c.id,
      childRid: c.rid,
      childName: c.name,
      parentName: state.me?.name || '',
      createdAt: c.boundAt || '',
      status: label('bindingStatus', 'CONFIRMED'),
      statusCode: 'CONFIRMED',
    }))
    const pending = (state.parentBindings || []).filter((b) => b.statusCode === 'PENDING')
    return [...confirmed, ...pending]
  },
  /** E106 凭 6 位家长码发起绑定申请（学生确认后才是 CONFIRMED） */
  addParentBinding: async (parentName, codeValue) => {
    requireOnline('parentBindings')
    const r = await mutate(null, () => http.post('/parent/bind', { code: String(codeValue).trim() }), {
      confirm: (res) => {
        const row = M.mapBinding({
          ...res,
          studentId: res.student?.id,
          studentName: res.student?.name,
          parentName: res.parentName || parentName,
        }, ctx)
        const i = state.parentBindings.findIndex((b) => b.rid === row.rid)
        if (i >= 0) state.parentBindings[i] = row
        else state.parentBindings.push(row)
      },
    })
    return r
  },
  /** E109 解除绑定（保留记录供审计，服务端置 REVOKED） */
  removeParentBinding: (id) => {
    requireOnline('parentBindings')
    const localId = Number(id)
    const rid = alias.remoteId('parentBindings', localId) || id
    const childRid = (state.parentChildren || []).find((c) => c.bindingId === localId)?.rid
    return mutate(
      (s) => {
        s.parentBindings = s.parentBindings.filter((b) => b.id !== localId)
        if (childRid) s.parentChildren = s.parentChildren.filter((c) => c.rid !== childRid)
      },
      () => http.delete(`/parent/bindings/${rid}`),
      { optimistic: false },
    )
  },

  // ---- 统计 ----
  /** E40–E44 学习统计快照（overview / 录入趋势 / 学科分布 / 难度正确率 / 活跃趋势） */
  getStats: () => state.stats,

  getStudentStats: () => {
    const total = state.questions.length
    const mastered = state.questions.filter(q => q.mastery === '已掌握').length
    return {
      total,
      mastered,
      rate: total ? Math.round((mastered / total) * 1000) / 10 + '%' : '0%',
    }
  },

  // ============================================================
  // 系统日志（E75 读 / E121 清理）
  // ============================================================
  /**
   * 日志行来自 E75（audit_logs）灌入的快照：级别与日期服务端同参可筛，
   * 关键词无对应查询参数（G-17），故统一在门面侧过滤，页面拿到的都是服务端行。
   */
  getLogs: ({ level, from, to, keyword } = {}) => {
    let rows = state.systemLogs.slice()
    if (level && level !== '全部' && level !== 'ALL') rows = rows.filter((l) => l.level === level)
    if (from) {
      const f = parseDay(from)
      rows = rows.filter((l) => { const d = parseDay(l.createdAt); return d && f && d >= f })
    }
    if (to) {
      const t = parseDay(to)
      rows = rows.filter((l) => { const d = parseDay(l.createdAt); return d && t && d <= t })
    }
    if (keyword) {
      const kw = keyword.toLowerCase()
      rows = rows.filter((l) => (l.content || '').toLowerCase().includes(kw) || (l.module || '').toLowerCase().includes(kw))
    }
    return rows
  },

  refreshLogs: () => refreshLogs(),

  /**
   * E121 清理审计日志：服务端拒绝无条件清空，必须带 level 或 before。
   * until 用页面「截止日期」（含当天），故截到次日零点。
   */
  clearLogs: async ({ level, until } = {}) => {
    requireOnline('systemLogs')
    const q = {}
    if (level && level !== '全部' && level !== 'ALL') q.level = level
    if (until) {
      const d = parseDay(String(until).replace(/\./g, '-'))
      if (!d) throw new Error('截止日期格式应为 YYYY-MM-DD 或 YYYY.MM.DD')
      q.before = addDays(d, 1).toISOString()
    }
    if (!q.level && !q.before) throw new Error('清理日志需至少指定级别或截止日期')
    const res = await mutate(null, () => http.delete('/admin/logs', { query: q }), { optimistic: false })
    await refreshLogs()
    return res
  },

  // ============================================================
  // 系统配置 / AI 用量 / 管理概览（E70 / E71 / E115）
  // ============================================================
  getAppConfig: () => state.appConfig,

  /** 概览重取（E115）：Dashboard 的刷新按钮按卡片粒度重算，不整批 hydrate */
  refreshAdminOverview: () => refreshAdminOverview(),

  /**
   * E71 是单键端点：能映射到 app_configs 的键逐个 PATCH，写成功后按服务端权威值回读。
   * autoBackup / autoBackupCron 服务端没有调度器（G-18），只落本机快照。
   */
  updateAppConfig: async (patch) => {
    requireOnline('appConfig')
    const entries = Object.entries(patch || {})
    if (!entries.length) return state.appConfig
    const remote = entries.filter(([k]) => CONFIG_KEYS[k])
    await mutate(
      (s) => { s.appConfig = { ...s.appConfig, ...Object.fromEntries(entries) } },
      () => Promise.all(remote.map(([k, v]) => http.patch(`/admin/config/${CONFIG_KEYS[k]}`, { value: configValue(v) }, { idempotencyKey: idem('config') }))),
      { optimistic: true },
    )
    if (remote.length) await refreshConfig(remote.map(([k]) => CONFIG_KEYS[k]))
    return state.appConfig
  },

  /** AI 用量：无独立端点，由 E115 的 aiCalls 字段承载（§6.13 行 61） */
  getAiUsage: () => {
    const ai = state.adminOverview?.aiCalls
    if (!ai) return { calls: 0, cost: 0, tokens: 0, cacheHitRate: 0 }
    return { calls: ai.count, cost: ai.cost, tokens: ai.tokens, cacheHitRate: ai.cacheHitRate }
  },

  /** 管理概览：全部字段由 E115 承载；未灌入即返回零值，不再本地伪造用户数、费用与趋势 */
  getAdminStats: () => {
    const o = state.adminOverview
    if (!o) {
      return {
        totalUsers: 0, activeUsers: 0, newToday: 0, totalEntries: 0, entriesToday: 0,
        aiCalls: 0, aiCost: 0, cacheHitRate: 0, pendingTasks: 0,
        storageUsed: fmtSize(0), storageUsedBytes: 0, health: 'unhealthy', trend: [],
      }
    }
    const reachable = snapshotMeta.status !== 'failed'
    return {
      totalUsers: o.totalUsers,
      activeUsers: o.activeWeek,
      newToday: o.newUsersToday,
      totalEntries: o.totalEntries,
      entriesToday: o.entriesToday,
      aiCalls: o.aiCalls.count,
      aiCost: o.aiCalls.cost,
      cacheHitRate: o.aiCalls.cacheHitRate,
      pendingTasks: o.pendingTasks,
      storageUsed: o.storageUsed,
      storageUsedBytes: o.storageUsedBytes,
      // E115 没有健康字段：概览能取到即视为 healthy，只有整轮 hydrate 失败（后端不可达）才降级，重灌中不闪异常
      health: reachable ? 'healthy' : 'unhealthy',
      trend: o.trend,
    }
  },

  // ============================================================
  // AI 结果缓存（E119 观测 / E120 清理；缓存在服务端进程内，前端不参与命中）
  // ============================================================
  getAICache: () => state.aiCache,

  getAICacheStats: () => {
    const s = state.aiCacheStats
    const bytes = s?.bytes ?? state.aiCache.reduce((sum, c) => sum + (c.bytes || 0), 0)
    return {
      entries: s?.entries ?? state.aiCache.length,
      sizeBytes: bytes,
      sizeText: fmtSize(bytes),
      hitRate: s?.hitRate ?? 0,
      retentionDays: state.appConfig.cacheRetentionDays,
    }
  },

  refreshAiCache: () => refreshAiCache(),

  /**
   * E120：olderThanDays=0 全清（页面「一键清理」即此口径）；
   * 显式不传则由服务端按系统配置 cache_retention_days 取截止。
   */
  clearAICache: async ({ olderThanDays = 0, feature = null } = {}) => {
    requireOnline('aiCache')
    const before = store.getAICacheStats()
    const res = await mutate(
      null,
      () => http.post('/admin/cache/clear', { olderThanDays, feature }, { idempotencyKey: idem('cache') }),
      { optimistic: false },
    )
    await refreshAiCache()
    const after = store.getAICacheStats()
    const freedBytes = res?.freedBytes ?? Math.max(0, before.sizeBytes - after.sizeBytes)
    const removed = res?.removed ?? Math.max(0, before.entries - after.entries)
    return { entries: removed, sizeBytes: freedBytes, sizeText: fmtSize(freedBytes) }
  },

  // ============================================================
  // 数据备份（E80 列表 / E116 创建 / E117 下载 / E118 删除）
  // ============================================================
  getBackups: () => state.backups,

  getBackup: (id) => state.backups.find((b) => b.id === Number(id) || b.rid === id),

  refreshBackups: () => refreshBackups(),

  /**
   * E116 建任务是异步的：轮询 E80 到终态再返回权威行，页面不再自造「完成」状态。
   * 超时仍排队则返回最后一行（statusCode 为 PENDING/RUNNING），由页面提示稍后刷新。
   */
  createBackup: async ({ scope = 'all', format = 'JSON', name = null } = {}) => {
    requireOnline('backups')
    const res = await mutate(
      null,
      () => http.post('/admin/backups', { scope, format, name }, { idempotencyKey: idem('backup') }),
      { optimistic: false },
    )
    alias.bind('backups', res.id)
    let row = null
    for (let i = 0; i < 12; i++) {
      const items = await refreshBackups()
      row = items.find((b) => b.rid === res.id) || row
      if (row && (row.statusCode === 'DONE' || row.statusCode === 'FAILED')) break
      await sleep(400)
    }
    refreshAdminOverview().catch(() => null)
    return row
  },

  deleteBackup: async (id) => {
    requireOnline('backups')
    const rid = alias.remoteId('backups', id)
    if (!rid) throw new Error('备份尚未同步，请刷新后重试')
    await mutate(null, () => http.delete(`/admin/backups/${rid}`), { optimistic: false })
    const items = await refreshBackups()
    refreshAdminOverview().catch(() => null)
    return items
  },

  /** E117 下载已有备份产物（task id 或 backups 目录内的受管文件名均可） */
  downloadBackup: async (id) => {
    const row = store.getBackup(id)
    const key = row?.rid || id
    if (!key) throw new Error('备份尚未同步，请刷新后重试')
    return downloadArtifact(`/admin/backups/${encodeURIComponent(key)}/download`, row?.filename || `backup-${key}`)
  },

  // ============================================================
  // 打印数据组装（E58）
  // ============================================================
  /**
   * E58 只按错题本或筛选条件取题，没有 entryId 白名单入参（G-23），
   * 所以「打印所选」是把勾选的本地 id 作为客户端过滤条件套在返回值上。
   */
  getPrintData: async ({
    notebookId = null,
    filter = null,
    includeAnswer = true,
    includeAnalysis = false,
    scale = 1,
    entryIds = null,
  } = {}) => {
    requireOnline('questions')
    const body = { includeAnswer: !!includeAnswer, includeAnalysis: !!includeAnalysis, scale }
    if (notebookId) {
      const rid = alias.remoteId('notebooks', notebookId)
      if (!rid) throw new Error('错题本尚未同步，请刷新后重试')
      body.notebookId = rid
    } else if (filter) {
      const f = {}
      const mastery = filter.mastery && (Array.isArray(filter.mastery) ? filter.mastery : [filter.mastery])
      if (mastery && mastery.length) f.mastery = mastery.map((m) => code('mastery', m) || m).join(',')
      if (filter.subject) f.subject = code('subject', filter.subject) || filter.subject
      if (Array.isArray(filter.tagIds) && filter.tagIds.length) {
        f.tagIds = filter.tagIds.map((t) => alias.remoteId('tags', t) || t)
      }
      if (!f.mastery && !f.subject && !f.tagIds) throw new Error('请先选择筛选条件')
      body.filter = f
    } else if (Array.isArray(entryIds) && entryIds.length) {
      // E58 无 entryId 入参（G-23）：先按全掌握度取回，再在本地截取勾选的子集
      body.filter = { mastery: ['NEW', 'REVIEWING', 'MASTERED'].join(',') }
    } else {
      throw new Error('请选择错题本或筛选条件')
    }

    const res = await http.post('/print/data', body)
    let questions = (res.questions || []).map((q) => ({ ...q, id: ctx.localId('questions', q.id) }))
    if (Array.isArray(entryIds) && entryIds.length) {
      const pick = new Set(entryIds.map(Number))
      questions = questions.filter((q) => pick.has(q.id))
    }
    const perPage = Math.max(1, Math.round(8 / (Number(scale) || 1)))
    return {
      notebook: res.notebook ? { id: ctx.localId('notebooks', res.notebook.id), ...res.notebook } : null,
      filterCount: questions.length,
      pages: Math.ceil(questions.length / perPage),
      questions,
    }
  },

  // ============================================================
  // 数据导入导出（E59–E64）
  // ============================================================
  getExportTasks: () => state.exportTasks,

  refreshExportTasks: () => refreshExportTasks(),

  /** E59 同步执行，返回时产物已就绪；页面用 taskId 走 E62 下载 */
  createExport: async (type) => {
    requireOnline('exports')
    const res = await mutate(null, () => http.post('/exports', { type }, { idempotencyKey: idem('export') }), {
      optimistic: false,
    })
    let row = null
    for (let i = 0; i < 10; i++) {
      const items = await refreshExportTasks()
      row = items.find((t) => t.rid === res.taskId) || row
      if (row && (row.statusCode === 'DONE' || row.statusCode === 'FAILED')) break
      await sleep(300)
    }
    if (!row || row.statusCode === 'FAILED') throw new ApiError('COMMON_UPSTREAM', 500, '导出失败，请稍后重试')
    return row
  },

  /** E62 下载导出产物 */
  downloadExport: async (id) => {
    const row = state.exportTasks.find((t) => t.id === Number(id) || t.rid === id)
    const rid = row?.rid || alias.remoteId('dataTasks', id) || id
    if (!rid) throw new Error('导出任务尚未同步，请刷新后重试')
    return downloadArtifact(`/exports/${encodeURIComponent(rid)}/download`, row?.filename || `export-${rid}`)
  },

  /** E09 上传 JSON 备份 + E63 版本兼容与冲突预检 */
  precheckImport: async (input, { fileName } = {}) => {
    requireOnline('imports')
    const name = fileName || input?.name || 'backup.json'
    // 备份是文本而非图片：不能走 dataURL 解码，直接按 JSON 组装 multipart
    const text = typeof input === 'string' ? input : input instanceof Blob ? await input.text() : String(input ?? '')
    const form = new FormData()
    form.append('file', new Blob([text], { type: 'application/json' }), /\.json$/i.test(name) ? name : `${name}.json`)
    const uploaded = await http.upload('/uploads', form, { timeout: 60000 })
    const res = await http.post('/imports/precheck', { importFileId: uploaded.imageId })
    return {
      version: res.version,
      compatible: !!res.compatible,
      conflicts: res.conflicts || [],
      counts: res.counts || {},
      importToken: res.importToken,
      fileName: name,
    }
  },

  /** E64 预检后导入（CREATE_ALL / SKIP），导入后整体换血错题本/标签/错题快照 */
  confirmImport: async ({ importToken, mode = 'SKIP' } = {}) => {
    requireOnline('imports')
    if (!importToken) throw new Error('请先执行导入预检')
    const res = await mutate(null, () => http.post('/imports/confirm', { importToken, mode }, { idempotencyKey: idem('import') }), {
      optimistic: false,
    })
    await hydrate({ force: true }).catch(() => null)
    return {
      notebooks: res?.imported?.notebooks ?? 0,
      entries: res?.imported?.entries ?? 0,
      tags: res?.imported?.tags ?? 0,
      skipped: res?.skipped ?? 0,
    }
  },

  // ============================================================
  // 举一反三 / 练习（E32–E36、E122）
  // ============================================================
  /** 练习记录即变式题本体：E32 生成即落库，未判分的仍是「题」 */
  getPracticeQuestions: (entryId) =>
    state.practiceRecords.filter((p) => !p.judged && (!entryId || p.entryId === Number(entryId))),

  getPracticeQuestion: (id) => state.practiceRecords.find((p) => p.id === Number(id)),

  /** E32 生成 n 道变式题（服务端直接落 n 条练习记录） */
  generateSimilar: async ({ entryId, difficulty = '适中', count = 4 } = {}) => {
    requireOnline('practiceRecords')
    const body = { difficulty: code('difficulty', difficulty) || 'MEDIUM', count: Number(count) || 1 }
    if (entryId) {
      const rid = alias.remoteId('questions', entryId)
      if (!rid) throw new Error('源题尚未同步，请刷新后重试')
      body.entryId = rid
    }
    let created = []
    await mutate(
      null,
      () => http.post('/practice/generate', body, { idempotencyKey: idem('practice') }),
      {
        optimistic: false,
        confirm: (res, s) => {
          created = ((res && res.items) || []).map((x) => M.mapPracticeRecord(x, ctx))
          s.practiceRecords = [...created, ...s.practiceRecords]
        },
      },
    )
    return created
  },

  /** E33 提交作答 */
  answerPractice: (id, myAnswer) => {
    requireOnline('practiceRecords')
    const rid = alias.remoteId('practiceRecords', id)
    return patchRow('practiceRecords', id, () => http.post(`/practice/${rid}/answer`, { userAnswer: String(myAnswer) }),
      M.mapPracticeRecord, { myAnswer: String(myAnswer), status: '待判分', answered: true })
  },

  /** E34 自判，同时刷新练习记录与统计 */
  judgePractice: async (id, correct, note = '') => {
    requireOnline('practiceRecords')
    const rid = alias.remoteId('practiceRecords', id)
    const row = await patchRow('practiceRecords', id,
      () => http.post(`/practice/${rid}/judge`, { result: correct ? 'CORRECT' : 'WRONG', note: note || undefined }),
      M.mapPracticeRecord, { status: '已完成', result: correct ? '正确' : '错误', judged: true })
    return row
  },

  getPracticeRecords: () => state.practiceRecords,

  deletePracticeRecord: (id) => {
    requireOnline('practiceRecords')
    const rid = alias.remoteId('practiceRecords', id)
    return removeRow('practiceRecords', id, () => http.delete(`/practice/records/${rid}`))
  },

  clearPracticeRecords: async () => {
    requireOnline('practiceRecords')
    let n = 0
    await mutate(null, () => http.delete('/practice/records'), {
      optimistic: false,
      confirm: (res, s) => { n = (res && res.deleted) ?? s.practiceRecords.length; s.practiceRecords = [] },
    })
    return n
  },

  getPracticeStats: () => {
    const records = state.practiceRecords
    const total = records.length
    const right = records.filter((r) => r.result === '正确').length
    const accuracyNum = total ? Math.round((right / total) * 1000) / 10 : 0
    const byTopic = {}
    const byDifficulty = {}
    records.forEach((r) => {
      byTopic[r.topic] = byTopic[r.topic] || { total: 0, right: 0 }
      byTopic[r.topic].total++
      if (r.result === '正确') byTopic[r.topic].right++
      byDifficulty[r.difficulty] = byDifficulty[r.difficulty] || { total: 0, right: 0 }
      byDifficulty[r.difficulty].total++
      if (r.result === '正确') byDifficulty[r.difficulty].right++
    })
    return {
      total,
      right,
      accuracy: `${accuracyNum}%`,
      accuracyNum,
      recent30: records.filter((r) => diffDays(r.date, new Date()) <= 30).length,
      streak: computeStreak(records),
      topics: Object.entries(byTopic)
        .map(([topic, v]) => ({ topic, total: v.total, right: v.right, accuracy: Math.round((v.right / v.total) * 100) }))
        .sort((a, b) => b.total - a.total),
      difficulties: ['简单', '适中', '困难', '挑战'].map((d) => {
        const v = byDifficulty[d] || { total: 0, right: 0 }
        return { difficulty: d, total: v.total, right: v.right, accuracy: v.total ? Math.round((v.right / v.total) * 100) : 0 }
      }),
    }
  },

  /** 导出练习记录（json | csv） */
  exportPracticeRecords: (format = 'json') => {
    const records = state.practiceRecords
    if (format === 'csv') {
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const head = ['知识点', '难度', '我的作答', '参考答案', '结果', '日期'].join(',')
      const rows = records.map((r) => [r.topic, r.difficulty, r.myAnswer, r.reference, r.result, r.date].map(esc).join(','))
      return [head, ...rows].join('\n')
    }
    return JSON.stringify({ exportedAt: nowStr(), total: records.length, records }, null, 2)
  },

  // ============================================================
  // 复习计划（艾宾浩斯 1-2-4-7-15-30）
  // ============================================================
  // 复习计划（艾宾浩斯 1-2-4-8-15-30，与服务端 services/review.js 同口径）

  /** E37 今日队列 + 错题行的 nextReview 拼出页面既有的两种视角 */
  getTodayReview: () => {
    const plan = store.getReviewPlan()
    const t = state.reviews.today
    if (!t) {
      // 快照未灌入时只给本地可算的部分，进度/完成数不做假值
      const items = plan.filter((p) => p.dueToday || p.overdue)
      return {
        items,
        doneToday: 0,
        todayCount: items.length,
        remaining: items.length,
        progress: 0,
        overdue: plan.filter((p) => p.overdue).length,
        upcoming: 0,
      }
    }
    const byId = new Map(state.questions.map((q) => [q.id, q]))
    const items = t.items.map((i) => {
      const q = byId.get(i.entryId) || {}
      const due = parseDay(i.nextReviewAt || q.nextReview)
      const overdueDays = due ? diffDays(due, new Date()) : 0
      return {
        entryId: i.entryId,
        entryRid: i.entryRid,
        title: q.title || (i.stem || '').slice(0, 40),
        topic: (q.tags && q.tags[0]) || '综合',
        subject: q.subject || '',
        mastery: q.mastery || label('mastery', 'REVIEWING'),
        round: (i.reviewStage ?? 0) + 1,
        lastResult: i.lastResult,
        dueDate: i.nextReviewAt || q.nextReview || '',
        overdue: overdueDays > 0,
        overdueDays: overdueDays > 0 ? overdueDays : 0,
        dueToday: overdueDays === 0,
      }
    })
    return {
      items,
      doneToday: t.todayDone,
      todayCount: t.todayCount + t.todayDone,
      remaining: items.length,
      progress: t.progress,
      overdue: plan.filter((p) => p.overdue).length,
      upcoming: plan.filter((p) => { const d = diffDays(new Date(), p.dueDate); return d > 0 && d <= 7 }).length,
    }
  },

  /** 逐题计划行：nextReview 来自 E17/E19，已是服务端权威排期 */
  getReviewPlan: () => {
    const today = new Date()
    return state.questions
      .filter((q) => q.mastery !== '已掌握' && q.nextReview)
      .map((q) => {
        const due = parseDay(q.nextReview)
        const overdueDays = due ? diffDays(due, today) : 0
        return {
          entryId: q.id,
          title: q.title,
          topic: (q.tags && q.tags[0]) || '综合',
          subject: q.subject,
          mastery: q.mastery,
          round: (q.reviewStage ?? 0) + 1,
          dueDate: q.nextReview,
          overdue: overdueDays > 0,
          overdueDays: overdueDays > 0 ? overdueDays : 0,
          dueToday: !!due && overdueDays === 0,
        }
      })
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))
  },

  /**
   * E38 复习判定：三档自评映射到服务端两档（掌握→CORRECT，模糊/不会→WRONG）。
   * 返回给页面的 round/nextReview/mastery 全部取服务端权威值。
   */
  submitReview: async (entryId, result) => {
    requireOnline('questions')
    const q = state.questions.find((x) => x.id === Number(entryId))
    if (!q) return null
    const rid = alias.remoteId('questions', q.id)
    if (!rid) throw new Error('该题尚未同步到服务端，请刷新后重试')
    const body = { result: result === '掌握' ? 'CORRECT' : 'WRONG' }
    let log = null
    await mutate(null, () => http.post(`/reviews/entries/${rid}`, body), {
      optimistic: false,
      confirm: (res, s) => {
        const row = s.questions.find((x) => x.id === Number(entryId))
        log = M.mapReviewLog(res, ctx, body.result)
        if (row) {
          row.reviewStage = res.reviewStage ?? row.reviewStage
          row.mastery = label('mastery', res.mastery)
          row.status = row.mastery
          row.nextReview = res.nextReviewAt ? fmtDay(res.nextReviewAt) : ''
          row.nextReviewAt = res.nextReviewAt || null
          row.masteredAt = res.masteredAt ? fmtDay(res.masteredAt) : ''
        }
        if (log) s.reviewLogs.unshift(log)
      },
    })
    await refreshReviews()
    return {
      log,
      question: state.questions.find((x) => x.id === Number(entryId)),
      nextReview: log?.nextReview || '',
      mastery: log?.masteryAfter || '',
    }
  },

  /** 复习日志只有写入端点、没有读取端点（缺口 G-04），当前展示的是本次会话累计 */
  getReviewLogs: (entryId) =>
    (entryId ? state.reviewLogs.filter((l) => l.entryId === Number(entryId)) : state.reviewLogs),

  /** 本轮复习结算汇总 */
  summarizeReview: (results = []) => ({
    total: results.length,
    correct: results.filter((r) => r.result === '掌握').length,
    fuzzy: results.filter((r) => r.result === '模糊').length,
    wrong: results.filter((r) => r.result === '不会').length,
    skipped: results.filter((r) => r.result === '跳过').length,
    newlyMastered: results.filter((r) => r.masteryAfter === '已掌握').length,
  }),

  /** E38 手动调整：指定轮次/下次复习日期直接落库；reset 回到未开始 */
  adjustReview: async (entryId, { round, nextReview, reset = false } = {}) => {
    requireOnline('questions')
    const localId = Number(entryId)
    const rid = alias.remoteId('questions', localId)
    if (!rid) throw new Error('该题尚未同步到服务端，请刷新后重试')
    const body = reset
      ? { reset: true }
      : {
          stage: round ? Math.max(0, Math.min(Number(round) - 1, REVIEW_INTERVALS.length - 1)) : undefined,
          nextReviewAt: nextReview ? new Date(String(nextReview).replace(/\./g, '-')).toISOString() : undefined,
        }
    // E38 只回复习字段，标签/图集要整行才不丢，判定后补一次 E19 详情
    await mutate(
      null,
      async () => {
        await http.post(`/reviews/entries/${rid}`, body)
        return http.get(`/entries/${rid}`)
      },
      {
        optimistic: false,
        confirm: (r, s) => {
          const i = s.questions.findIndex((x) => x.id === localId)
          if (i >= 0 && r) s.questions[i] = M.mapEntry(r, ctx, r)
        },
      },
    )
    const q = state.questions.find((x) => x.id === localId)
    await refreshReviews()
    return q
  },

  // ============================================================
  // 整卷 / OCR 会话（E45–E57；30 天保留与回收归服务端，前端不再自行清理）
  // ============================================================

  /** E46：会话列表来自快照（hydrate 已灌入），只按来源过滤 */
  getSheetSessions: (source) => {
    const rows = source ? state.sheetSessions.filter((s) => s.source === source) : state.sheetSessions
    return rows.slice().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  },

  /** E47：hydrate 时已逐会话拉过详情，页面同步读快照 */
  getSheetSession: (id) => state.sheetSessions.find((s) => s.id === Number(id)),

  /** E49 放弃会话（服务端级联删页与题） */
  deleteSheetSession: async (id) => {
    const s = state.sheetSessions.find((x) => x.id === Number(id))
    const rid = s?.rid
    if (!rid) { requireOnline('sheetSessions'); throw new Error('会话尚未同步到服务端，请刷新后重试') }
    await removeRow('sheetSessions', id, () => http.delete(`/sheet-sessions/${rid}`))
    return true
  },

  createSheetSession: async ({ source = 'SHEET', title } = {}) => {
    requireOnline('sheetSessions')
    const name = title || (source === 'OCR' ? 'OCR 识别任务' : '整卷识别任务')
    const placeholder = {
      id: nextId(state.sheetSessions),
      title: name,
      source,
      status: label('sheetStatus', 'UPLOADED'),
      statusCode: 'UPLOADED',
      pageCount: 0,
      questionCount: 0,
      confirmedCount: 0,
      createdAt: todayStr(),
      updatedAt: todayStr(),
      pages: [],
      questions: [],
    }
    const s = await createRow(
      'sheetSessions',
      placeholder,
      () => http.post('/sheet-sessions', { title: name, source }, { idempotencyKey: idem('sheet') }),
      (r, c) => M.mapSheetSession(r, c),
    )
    return s
  },

  /** E09 逐页上传拿 imageIds → E50 绑定为会话页 */
  addSheetPages: async (sessionId, pages) => {
    const s = sheetTarget(sessionId)
    const imageIds = await uploadImages(pages)
    if (!imageIds.length) throw new Error('页图上传失败，请重试')
    await mutate(null, () => http.post(`/sheet-sessions/${s.rid}/pages`, { imageIds }), { optimistic: false })
    const fresh = await refreshSheetSession(s.rid)
    return fresh.pages
  },

  /** E51 页序调整：整卷口径重排，页与题的关联靠题框里的 pageId，重排不丢题 */
  reorderSheetPages: async (sessionId, from, to) => {
    const s = sheetTarget(sessionId)
    const arr = s.pages.map((p) => p.rid)
    if (from < 0 || to < 0 || from >= arr.length || to >= arr.length || from === to) return s
    const [moved] = arr.splice(from, 1)
    arr.splice(to, 0, moved)
    await mutate(null, () => http.patch(`/sheet-sessions/${s.rid}/pages/reorder`, { pageIds: arr }), { optimistic: false })
    return refreshSheetSession(s.rid)
  },

  /** E52 整卷拆题：题框由服务端生成（真实 OCR 未接入），本地伪造识别整段删除 */
  analyzeSheetSession: async (sessionId) => {
    const s = sheetTarget(sessionId)
    await mutate(null, () => http.post(`/sheet-sessions/${s.rid}/analyze`, {}), { optimistic: false })
    const fresh = await refreshSheetSession(s.rid)
    return fresh
  },

  /**
   * 单题改形分两路：题框与勾选走 E53，题干 / 答案 / 解析走 E56。
   * mask（涂抹遮罩 dataURL）、tags（题目标签）服务端无存储位 → 只改快照，见设计方案 §6.20 G-05/G-14。
   */
  updateSheetQuestion: async (sessionId, qid, patch = {}) => {
    const s = sheetTarget(sessionId)
    const row0 = s.questions.find((x) => x.id === Number(qid))
    if (!row0) throw new Error('题目不存在')
    const localOnly = defined({ mask: patch.mask, tags: patch.tags })

    // 补画的框没有服务端身份（G-05），改形只落快照
    if (!row0.rid) {
      await localSheetEdit(() => { Object.assign(row0, defined(patch)) })
      return row0
    }

    const frameBody = {}
    if (patch.box !== undefined) frameBody.questionFrame = { ...patch.box, pageId: row0.pageRid || undefined }
    if (patch.handwritingFrame !== undefined) frameBody.handwritingFrame = patch.handwritingFrame
    if (patch.selected !== undefined) frameBody.isSelected = !!patch.selected

    const contentBody = defined({
      stem: patch.stem, answer: patch.answer, analysis: patch.analysis,
      subject: patch.subject, mastery: patch.mastery, note: patch.note,
    })

    const shape = defined({
      box: patch.box, handwritingFrame: patch.handwritingFrame, selected: patch.selected,
      stem: patch.stem, answer: patch.answer, analysis: patch.analysis,
    })
    let row = row0
    if (Object.keys(frameBody).length) {
      row = await patchSheetQuestion(s, row0.id, () => http.patch(`/sheet-sessions/${s.rid}/questions/${row0.rid}`, frameBody), { ...shape, ...localOnly })
    }
    if (Object.keys(contentBody).length) {
      row = await patchSheetQuestion(s, row0.id, () => http.patch(`/sheet-sessions/${s.rid}/questions/${row.rid}/verify`, contentBody), { ...shape, ...localOnly })
    }
    if (!Object.keys(frameBody).length && !Object.keys(contentBody).length && Object.keys(localOnly).length) {
      await localSheetEdit(() => { Object.assign(row, localOnly) })
    }
    return row
  },

  /** 补画遗漏框：G-05 无 POST .../questions 端点，只在本地可见，E47 重取后会丢 */
  addSheetQuestion: async (sessionId, { pageId, box, stem = '（待识别）' } = {}) => {
    const s = sheetTarget(sessionId)
    const q = {
      id: ctx.localId('sheetQuestions', `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      rid: null,
      no: s.questions.length + 1,
      pageId: Number(pageId) || s.pages[0]?.id,
      pageRid: s.pages.find((p) => p.id === Number(pageId))?.rid || s.pages[0]?.rid || null,
      box: box || { x: 0.1, y: 0.1, w: 0.5, h: 0.15 },
      handwritingFrame: null,
      stem,
      answer: '',
      analysis: '',
      tags: [],
      status: label('sheetQuestionStatus', 'PENDING'),
      statusCode: 'PENDING',
      selected: true,
      verified: false,
      mask: null,
      slice: null,
      entryId: null,
    }
    await localSheetEdit((st) => {
      const sess = st.sheetSessions.find((x) => x.rid === s.rid)
      sess.questions.push(q)
    })
    return q
  },

  /** G-06：无 DELETE .../questions/{qid}，删除只在本地生效，E47 重取后复原 */
  removeSheetQuestion: async (sessionId, qid) => {
    const s = sheetTarget(sessionId)
    await localSheetEdit((st) => {
      const sess = st.sheetSessions.find((x) => x.rid === s.rid)
      if (!sess) return
      sess.questions = sess.questions.filter((q) => q.id !== Number(qid))
      sess.questions.forEach((q, i) => { q.no = i + 1 })
    })
    return s
  },

  /** E54 生成双切片（服务端 mock 直接引用页图路径），页面预览用原题切片 URL */
  sliceSheetQuestion: async (sessionId, qid) => {
    const s = sheetTarget(sessionId)
    const q = s.questions.find((x) => x.id === Number(qid))
    if (!q?.rid) throw new Error('补画的题框没有服务端身份（G-05），无法切片')
    await patchSheetQuestion(
      s,
      qid,
      () => http.post(`/sheet-sessions/${s.rid}/questions/${q.rid}/slice`, {}),
      {},
      (r) => ({ slice: M.uploadUrl(r?.originalSlicePath) }),
    )
    return state.sheetSessions.find((x) => x.rid === s.rid)?.questions.find((x) => x.id === Number(qid))
  },

  /** E55 单题 AI 分析（服务端 regenerate + 落 ai_call_logs，失败由服务端报错驱动页面重试） */
  analyzeSheetQuestion: async (sessionId, qid) => {
    const s = sheetTarget(sessionId)
    const q = s.questions.find((x) => x.id === Number(qid))
    if (!q?.rid) throw new Error('补画的题框没有服务端身份（G-05），无法分析')
    const row = await patchSheetQuestion(
      s,
      qid,
      () => http.post(`/sheet-sessions/${s.rid}/questions/${q.rid}/analyze`, {}, { idempotencyKey: idem('sheet') }),
      {},
      (r) => ({
        statusCode: r.status,
        status: label('sheetQuestionStatus', r.status),
        stem: r.stem || '',
        answer: r.answer || '',
        analysis: r.analysis || '',
        subject: r.subject ? label('subject', r.subject) : '',
      }),
    )
    return row
  },

  /** E56 校对保存单题（isVerified 无库列，「已校对」进度留在本地） */
  verifySheetQuestion: async (sessionId, qid, patch = {}) => {
    const s = sheetTarget(sessionId)
    const q = s.questions.find((x) => x.id === Number(qid))
    if (!q) throw new Error('题目不存在')
    const body = defined({ stem: patch.stem, answer: patch.answer, analysis: patch.analysis, subject: patch.subject, mastery: patch.mastery, note: patch.note })
    const shape = { ...body, verified: true }
    if (!q.rid) {
      await localSheetEdit(() => { Object.assign(q, shape) })
      return q
    }
    return patchSheetQuestion(
      s,
      qid,
      () => http.patch(`/sheet-sessions/${s.rid}/questions/${q.rid}/verify`, body),
      shape,
    )
  },

  /** E57 勾选批量入库（服务端建错题、打标签、会话置 DONE） */
  confirmSheetSession: async (sessionId, notebookId, questionIds, defaultTags = []) => {
    const s = sheetTarget(sessionId)
    const nb = state.notebooks.find((x) => x.id === Number(notebookId))
    if (!nb?.rid) {
      requireOnline('notebooks')
      throw new Error('错题本尚未同步，请刷新后重试')
    }
    const picked = (questionIds && questionIds.length ? questionIds.map(Number) : s.questions.filter((q) => q.selected).map((q) => q.id))
      .map((id) => s.questions.find((q) => q.id === id))
    const skipped = picked.filter((q) => !q?.rid).length
    const rids = picked.filter((q) => q?.rid).map((q) => q.rid)
    if (!rids.length) return { created: 0, entryIds: [], skipped }

    let res = null
    await mutate(
      null,
      async () => http.post(
        `/sheet-sessions/${s.rid}/confirm`,
        { notebookId: nb.rid, questionIds: rids, defaultTags: await resolveTagIds(defaultTags) },
        { idempotencyKey: idem('entry') },
      ),
      { optimistic: false, confirm: (r) => { res = r } },
    )
    const entryIds = (res?.entryIds || []).map((id) => ctx.localId('questions', id))
    await Promise.all([refreshSheetSession(s.rid), refreshNotebookEntries(nb.id)])
    return { created: res?.created || 0, entryIds, skipped }
  },

  // ---- 重置 ----
  /**
   * E76 服务端系统重置：清业务数据、保留用户与配置，重置前由服务端生成备份。
   * 服务端只在备份产物真实落盘后才返回 200，故这里拿到的 backupId/sizeBytes 即「可回滚」凭据；
   * 本地快照随后整体换血（清空 + 重新 hydrate），避免残留已删行。
   */
  resetSystem: async ({ confirmWord = 'RESET' } = {}) => {
    requireOnline('system')
    const res = await mutate(
      null,
      () => http.post('/admin/system/reset', { confirmWord }, { idempotencyKey: idem('reset'), timeout: 60000 }),
      { optimistic: false },
    )
    resetSnapshot()
    await hydrate({ force: true }).catch(() => null)
    return {
      backupId: res?.backupId || '',
      filename: res?.backupId || '',
      sizeBytes: res?.sizeBytes ?? null,
      resetAt: res?.resetAt || null,
    }
  },
}

export default store
