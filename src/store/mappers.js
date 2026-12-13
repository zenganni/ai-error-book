/**
 * 服务端响应 → 本地快照映射（ENG-002 §7.2 / §8 V2·V3·V4）
 *
 * 约定：
 * - 快照里的主键 `id` 仍是页面使用的稳定整数别名，服务端 cuid 记在同一条记录的 `rid` 上；
 *   页面里的 `Number(id)`、`/notebook/3` 之类的路由参数与相等比较因此全部不用改（Q8）。
 * - 日期一律转成页面既有的 `YYYY.MM.DD` / `YYYY.MM.DD HH:mm`。
 * - 英文枚举一律转成页面既有的展示串（见 enums.js）。
 * - 服务端字段缺失时留空/0，并在设计方案 §20 登记为契约缺口，不在门面伪造数据。
 */

import { fmtDay, fmtDateTime, isoDay, parseDay, todayStr, addDays, diffDays } from '../utils/date.js'
import { fmtSize, rate1 } from '../utils/format.js'
import { label, moduleOfAction } from './enums.js'

const NB_PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4']

const asArr = (v) => (Array.isArray(v) ? v : [])

/** listEnvelope 兼容取数组：裸数组响应与 {items} 响应都能读 */
export function asList(payload) {
  if (Array.isArray(payload)) return payload
  return asArr(payload?.items)
}

/** 按 rid 去重合并同类集合（如教学班与加入的班可能重叠） */
export function dedupeByRid(rows) {
  const seen = new Set()
  const out = []
  for (const row of rows) {
    if (!row?.rid || seen.has(row.rid)) continue
    seen.add(row.rid)
    out.push(row)
  }
  return out
}

/** 题干首行做标题，与演示数据「标题 = 一句话题干」口径一致 */
function titleOf(stem) {
  const line = String(stem || '').split('\n').find((l) => l.trim()) || ''
  return line.length > 34 ? `${line.slice(0, 34)}…` : line
}

function jsonOrNull(raw) {
  if (!raw) return null
  if (typeof raw === 'object') return raw
  try { return JSON.parse(raw) } catch { return null }
}

/** email → 页面登录名：本地别名域 @localhost 还原成本地名，其他邮箱取 local part */
export function usernameFromEmail(email) {
  const local = String(email || '').split('@')[0]
  return local || String(email || '')
}

/** 是否已过截止时刻（deadline + deadlineTime） */
export function isDeadlinePast(deadline, deadlineTime = '23:59') {
  const d = parseDay(deadline)
  if (!d) return false
  const m = String(deadlineTime || '23:59').match(/(\d{1,2}):(\d{2})/)
  if (m) d.setHours(Number(m[1]), Number(m[2]), 0, 0)
  return d.getTime() <= Date.now()
}

// ---------------- 用户 ----------------

export function mapUser(u, ctx) {
  if (!u) return null
  return {
    id: ctx.localId('users', u.id),
    rid: u.id,
    username: usernameFromEmail(u.email),
    name: u.name || '',
    role: label('role', u.role),
    email: u.email || '',
    // 服务端 User 无 grade 列（缺口 G-05），学段用 stage 表达
    stage: u.stage ? label('stage', u.stage) : '',
    grade: u.grade || '',
    enrollYear: u.enrollYear ?? '',
    language: u.language || 'ZH',
    firstLogin: !!u.mustChangePassword,
    status: label('userStatus', String(!!u.isActive)),
    isActive: !!u.isActive,
    lastActive: u.lastLoginAt ? fmtDay(u.lastLoginAt) : fmtDay(u.createdAt),
    lastActiveAt: u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : '',
    createdAt: fmtDay(u.createdAt),
    adminRow: u.lastLoginAt !== undefined,
  }
}

/** GET /api/users/me：额外带 aiStatus / appVersion */
export function mapMe(u, ctx) {
  const base = mapUser(u, ctx)
  if (!base) return null
  return {
    ...base,
    mustChangePassword: !!u.mustChangePassword,
    aiStatus: u.aiStatus || { available: false, features: [] },
    appVersion: u.appVersion || '',
  }
}

// ---------------- 错题本 ----------------

export function mapNotebook(n, ctx, index = 0) {
  return {
    id: ctx.localId('notebooks', n.id),
    rid: n.id,
    name: n.name || '',
    desc: n.description || '',
    count: n.entryCount ?? 0,
    date: fmtDay(n.createdAt),
    updatedAt: fmtDay(n.updatedAt),
    color: n.color || NB_PALETTE[index % NB_PALETTE.length],
  }
}

// ---------------- 错题 ----------------

export function mapEntryImage(img) {
  return {
    id: img.id,
    rid: img.id,
    imageId: img.id,
    kind: img.kind,
    name: img.name || '错题图片',
    size: img.size != null ? fmtSize(img.size) : '',
    url: img.url || null,
    sha256: img.sha256 || '',
    sortOrder: img.sortOrder ?? 0,
  }
}

/**
 * @param e E17 列表项或 E18/E20 响应（E17 起已带 tags / images，缺口 G-02 已关闭）
 * @param detail E19 详情，仅在调用方显式取详情时覆盖列表关联
 */
export function mapEntry(e, ctx, detail = null) {
  const meta = jsonOrNull(e.sourceMeta) || {}
  const rel = detail || e
  const tags = asArr(rel.tags)
  const images = asArr(rel.images)
  const mastery = label('mastery', e.mastery)
  const nextReview = e.nextReviewAt || detail?.info?.nextReviewAt
  return {
    id: ctx.localId('questions', e.id),
    rid: e.id,
    notebookId: ctx.localId('notebooks', e.notebookId),
    subject: e.subject ? label('subject', e.subject) : '综合',
    status: mastery,
    mastery,
    title: e.title || titleOf(e.stem),
    question: e.stem || '',
    answer: e.answer || '',
    analysis: e.analysis || '',
    note: e.note || '',
    tags: tags.map((t) => t.name),
    tagIds: tags.map((t) => t.id),
    images: images.map(mapEntryImage),
    source: label('source', e.source),
    sourceCode: e.source,
    reason: label('errorStatus', e.errorStatus),
    errorStatusCode: e.errorStatus,
    // 错因细分（概念不清 / 计算错误…）服务端无独立列，取 sourceMeta.errorType（缺口 G-07）
    errorType: meta.errorType || '',
    grade: e.gradeTerm || '',
    level: e.paperLevel || '',
    reviewStage: e.reviewStage ?? detail?.info?.reviewStage ?? 0,
    nextReview: nextReview ? fmtDay(nextReview) : '',
    nextReviewAt: nextReview || null,
    masteredAt: e.masteredAt ? fmtDay(e.masteredAt) : '',
    date: fmtDay(e.createdAt),
    createdAt: e.createdAt || null,
    updatedAt: fmtDay(e.updatedAt),
  }
}

// ---------------- 知识点 / 标签 ----------------

export function mapTag(t, ctx) {
  return {
    id: ctx.localId('tags', t.id),
    rid: t.id,
    parentId: t.parentId ? ctx.localId('tags', t.parentId) : null,
    parentRid: t.parentId || null,
    name: t.name || '',
    scope: t.scope || 'CUSTOM',
    subject: t.subject ? label('subject', t.subject) : '',
    subjectCode: t.subject || null,
    count: t.entryCount ?? 0,
    children: asArr(t.children).map((c) => mapTag(c, ctx)),
  }
}

// ---------------- 班级 ----------------

export function mapClass(c, ctx) {
  if (!c) return null
  return {
    id: ctx.localId('classes', c.id),
    rid: c.id,
    name: c.name || '',
    code: c.code || '',
    teacher: c.teacher?.name || '',
    teacherId: c.teacher?.id ? ctx.localId('users', c.teacher.id) : null,
    subject: c.subject ? label('subject', c.subject) : '',
    subjectCode: c.subject || null,
    grade: c.grade || '',
    stage: c.stage ? label('stage', c.stage) : '',
    studentCount: c.studentCount ?? 0,
    status: c.status || 'ACTIVE',
    myRole: c.myRole || null,
    createdAt: fmtDay(c.createdAt),
    members: asArr(c.memberIds).map((id) => ctx.localId('users', id)),
    memberRows: asArr(c.members).map((m) => mapClassMember(m, ctx)),
  }
}

/** E86 成员行：既当名单，也当非管理员账号下的「用户表片段」 */
export function mapClassMember(m, ctx) {
  return {
    id: ctx.localId('users', m.userId),
    rid: m.userId,
    userId: m.userId,
    username: usernameFromEmail(m.email),
    name: m.name || '',
    email: m.email || '',
    role: label('role', m.role),
    status: label('userStatus', String(!!m.isActive)),
    isActive: !!m.isActive,
    lastActive: m.lastActiveAt ? fmtDay(m.lastActiveAt) : '',
    joinedAt: fmtDay(m.joinedAt),
    entryCount: m.entryCount ?? 0,
    submissionRate: m.submissionRate ?? 0,
  }
}

// ---------------- 作业 ----------------

/** E93/E94 教师视角作业 */
export function mapAssignment(a, ctx) {
  if (!a) return null
  const past = isDeadlinePast(a.deadline, a.deadlineTime)
  const classIds = asArr(a.classIds).map((id) => ctx.localId('classes', id))
  return {
    id: ctx.localId('assignments', a.id),
    rid: a.id,
    title: a.title || '',
    subject: a.subject ? label('subject', a.subject) : '',
    subjectCode: a.subject || null,
    classId: classIds[0] ?? null,
    classRids: asArr(a.classIds),
    classIds,
    classNames: asArr(a.classNames),
    deadline: fmtDay(a.deadline),
    deadlineCode: isoDay(a.deadline),
    deadlineTime: a.deadlineTime || '23:59',
    description: a.description || '',
    requirement: a.requirement || '',
    allowResubmit: !!a.allowResubmit,
    teacher: a.createdBy?.name || a.teacher?.name || '',
    createdBy: a.createdBy?.id ? ctx.localId('users', a.createdBy.id) : null,
    createdAt: fmtDay(a.createdAt),
    submitted: a.submitted ?? a.stats?.submitted ?? 0,
    total: a.total ?? a.stats?.total ?? 0,
    questionCount: asArr(a.questions).length,
    status: a.status === 'PUBLISHED' ? (past ? '已截止' : '进行中') : label('assignmentStatus', a.status),
    rawStatus: a.status,
    questions: asArr(a.questions).map((q, i) => ({
      id: q.id,
      rid: q.id,
      no: q.orderNo ?? i + 1,
      text: q.text || '',
      imageId: q.imageId || null,
      image: q.imageId ? { rid: q.imageId, url: q.imageUrl || null } : null,
    })),
    stats: a.stats ? mapAssignmentStats(a.stats, ctx) : null,
    mySubmission: a.mySubmission ? mapSubmission(a.mySubmission, ctx) : null,
  }
}

/** E103 提交进度 */
export function mapAssignmentStats(s, ctx) {
  return {
    assignmentId: s.assignmentId ? (ctx ? ctx.localId('assignments', s.assignmentId) : s.assignmentId) : null,
    assignmentRid: s.assignmentId || null,
    title: s.title || '',
    total: s.total ?? 0,
    submitted: s.submitted ?? 0,
    unsubmitted: s.unsubmitted ?? 0,
    late: s.late ?? 0,
    graded: s.graded ?? 0,
    pending: s.pending ?? 0,
    rate: s.rate ?? 0,
    avgScore: s.avgScore ?? null,
    scoreBands: asArr(s.scoreBands).map((b) => ({ band: b.band, count: b.count ?? 0 })),
    students: asArr(s.students).map((st) => ({
      studentId: st.studentId ? (ctx ? ctx.localId('users', st.studentId) : st.studentId) : null,
      studentRid: st.studentId || null,
      name: st.name || '',
      submitted: !!st.submitted,
      late: !!st.late,
      score: st.score ?? null,
    })),
  }
}

export function mapSubmissionBrief(sub, ctx) {
  if (!sub) return null
  return {
    id: ctx.localId('submissions', sub.id),
    rid: sub.id,
    assignmentId: sub.assignmentId ? ctx.localId('assignments', sub.assignmentId) : null,
    studentId: sub.studentId ? ctx.localId('users', sub.studentId) : null,
    status: label('submissionStatus', sub.status),
    rawStatus: sub.status,
    score: sub.score ?? null,
    comment: sub.comment || '',
    submittedAt: fmtDateTime(sub.submittedAt),
    imageCount: sub.imageCount ?? 0,
  }
}

/** E97 学生作业视图行（服务端已派生 status/late/missing/daysLeft/editable） */
export function mapAssignmentView(v, ctx) {
  if (!v) return null
  return {
    id: ctx.localId('assignments', v.id),
    rid: v.id,
    title: v.title || '',
    subject: v.subject ? label('subject', v.subject) : '',
    subjectCode: v.subject || null,
    teacher: v.teacher || '',
    className: v.className || '',
    description: v.description || '',
    requirement: v.requirement || '',
    deadline: fmtDay(v.deadline),
    deadlineTime: v.deadlineTime || '23:59',
    deadlineText: `${fmtDay(v.deadline)} ${v.deadlineTime || '23:59'}`,
    allowResubmit: !!v.allowResubmit,
    status: label('viewStatus', v.status),
    rawStatus: v.status,
    late: !!v.late,
    missing: !!v.missing,
    past: !!v.past,
    daysLeft: v.daysLeft ?? null,
    editable: !!v.editable,
    graded: v.status === 'GRADED',
    submission: v.submission ? mapSubmissionBrief(v.submission, ctx) : null,
  }
}

/** E98 提交详情（教师 / 家长只读） */
export function mapSubmission(s, ctx) {
  if (!s) return null
  const images = asArr(s.images).map((img) => ({
    rid: img.imageId || img.id,
    imageId: img.imageId || img.id,
    name: img.name || '作答图片',
    size: img.size != null && typeof img.size === 'number' ? fmtSize(img.size) : String(img.size || ''),
    url: img.url || null,
    width: img.width ?? null,
    height: img.height ?? null,
    compressed: !!img.compressed,
  }))
  return {
    id: ctx.localId('submissions', s.id),
    rid: s.id,
    assignmentId: s.assignmentId ? ctx.localId('assignments', s.assignmentId) : null,
    assignmentRid: s.assignmentId || null,
    studentId: s.studentId ? ctx.localId('users', s.studentId) : null,
    studentRid: s.studentId || null,
    studentName: s.studentName || '',
    text: s.text || '',
    images,
    submittedAt: fmtDateTime(s.submittedAt),
    gradedAt: s.gradedAt ? fmtDateTime(s.gradedAt) : '',
    late: !!s.late,
    resubmitCount: s.resubmitCount ?? 0,
    status: label('submissionStatus', s.status),
    rawStatus: s.status,
    score: s.score ?? null,
    comment: s.comment || '',
    items: asArr(s.items).map((it, i) => ({
      rid: it.questionId,
      no: it.orderNo ?? i + 1,
      question: it.text || it.question || '',
      verdict: it.verdict || null,
      result: label('practiceResult', it.verdict || it.result),
      score: it.score ?? null,
      note: it.comment || it.note || '',
    })),
  }
}

// ---------------- 练习 / 复习 ----------------

export function mapPracticeRecord(r, ctx) {
  if (!r) return null
  const result = r.result ? label('practiceResult', r.result) : ''
  const answered = !!r.answeredAt
  const judged = !!r.judgedAt
  return {
    id: ctx.localId('practiceRecords', r.id),
    rid: r.id,
    entryId: r.entryId ? ctx.localId('questions', r.entryId) : null,
    entryRid: r.entryId || null,
    subject: r.subject ? label('subject', r.subject) : '综合',
    topic: r.tag || (r.subject ? label('subject', r.subject) : '综合'),
    difficulty: label('difficulty', r.difficulty),
    difficultyCode: r.difficulty,
    stem: r.stem || '',
    myAnswer: r.userAnswer || '',
    reference: r.referenceAnswer || '',
    // practice_records 表无解析列（缺口 G-12），页面「解析」区回落为参考答案
    answer: r.referenceAnswer || '',
    analysis: r.analysis || '',
    tags: asArr(r.tags),
    status: judged ? '已完成' : answered ? '待判分' : '待作答',
    answered,
    judged,
    result,
    resultCode: r.result || null,
    note: r.judgeNote || '',
    date: fmtDay(r.answeredAt || r.createdAt),
    answeredAt: fmtDateTime(r.answeredAt || r.createdAt),
  }
}

/** POST /api/reviews/entries/{id} 响应 → 本地复习日志行（复习日志无读端点，缺口 G-04） */
export function mapReviewLog(r, ctx, result) {
  if (!r) return null
  const next = r.nextReviewAt
  return {
    id: ctx.localId('reviewLogs', `${r.entryId}-${todayStr()}`),
    entryId: ctx.localId('questions', r.entryId),
    entryRid: r.entryId,
    round: r.reviewStage ?? 0,
    intervalDays: next ? Math.max(0, diffDays(new Date(), parseDay(next))) : 0,
    result: result != null ? label('reviewResult', result) : '',
    resultCode: result || null,
    masteryAfter: label('mastery', r.mastery),
    nextReview: next ? fmtDay(next) : '',
    date: todayStr(),
  }
}

// ---------------- 整卷 / OCR ----------------

/** 服务端存的磁盘绝对路径 → 浏览器可读 URL（E09 鉴权读取 /api/uploads/{file}，已可用的原样返回） */
export function uploadUrl(p) {
  const s = String(p || '')
  if (!s) return null
  if (s.startsWith('/') || s.startsWith('data:') || /^https?:\/\//.test(s)) return s
  const base = s.split(/[\\/]/).pop()
  return base ? `/api/uploads/${base}` : null
}

/** 题框列：服务端 TEXT 存 JSON，详情端点已解出对象，单题写透响应可能仍是字符串 */
function frameOf(v) {
  if (!v) return null
  if (typeof v !== 'string') return v
  try { return JSON.parse(v) } catch { return null }
}

/**
 * 整卷拆出的单题（E47 详情、E53/E55/E56 单题响应共用）。
 * SheetQuestion 没有 pageId 列，题页关联记在题框 JSON 的 pageId 上，取不到时按同 sortOrder 配对。
 */
export function mapSheetQuestion(q, ctx, pages = []) {
  if (!q) return null
  const box = frameOf(q.questionFrame)
  const handwritingFrame = frameOf(q.handwritingFrame)
  const pageRid = box?.pageId || pages.find((p) => p.sortOrder === q.sortOrder)?.rid || null
  return {
    id: ctx.localId('sheetQuestions', q.id),
    rid: q.id,
    no: (q.sortOrder ?? 0) + 1,
    pageId: pageRid ? ctx.localId('sheetPages', pageRid) : null,
    pageRid,
    box,
    handwritingFrame,
    stem: q.stem || '',
    answer: q.answer || '',
    analysis: q.analysis || '',
    subject: q.subject ? label('subject', q.subject) : '',
    status: label('sheetQuestionStatus', q.status),
    statusCode: q.status,
    selected: !!q.isSelected,
    verified: !!q.isVerified,
    // 遮罩涂抹图是浏览器内 dataURL，服务端无存储位（G-14）；切片仍指向 E54 落盘的原题切片
    mask: null,
    slice: uploadUrl(q.originalSlicePath),
    entryId: q.entryId ? ctx.localId('questions', q.entryId) : null,
  }
}

export function mapSheetSession(s, ctx, detail = null) {
  if (!s) return null
  const createdAt = s.createdAt || null
  const pages = asArr(detail?.pages).map((p, i) => ({
    id: ctx.localId('sheetPages', p.id),
    rid: p.id,
    imageRid: p.imageId || null,
    label: p.label || `第 ${(p.sortOrder ?? i) + 1} 页`,
    sortOrder: p.sortOrder ?? i,
    size: p.size != null ? fmtSize(p.size) : '',
    url: uploadUrl(p.url || p.imagePath),
  }))
  const questions = asArr(detail?.questions).map((q, i) => mapSheetQuestion(q, ctx, pages))
  return {
    id: ctx.localId('sheetSessions', s.id),
    rid: s.id,
    title: s.title || '',
    source: s.source,
    status: label('sheetStatus', s.status),
    statusCode: s.status,
    pageCount: s.pageCount ?? pages.length,
    questionCount: s.questionCount ?? questions.length,
    confirmedCount: s.confirmedCount ?? questions.filter((q) => q.selected).length,
    createdAt: fmtDateTime(createdAt),
    updatedAt: fmtDay(s.updatedAt),
    expiresAt: createdAt ? fmtDay(addDays(createdAt, 30)) : '',
    completedAt: s.completedAt ? fmtDateTime(s.completedAt) : '',
    pages,
    questions,
  }
}

// ---------------- 管理端 ----------------

export function mapAiConfigRow(row, current) {
  return {
    provider: row.provider || current?.provider || '',
    providerOptions: current?.providerOptions || [],
    endpoint: row.endpoint || '',
    apiKey: row.apiKeyMasked || '',
    model: row.model || '',
    timeout: row.timeout ?? current?.timeout ?? 180,
    costLimit: current?.costLimit ?? null,
    feature: row.feature,
    isActive: !!row.isActive,
  }
}

export function mapAiCache(e, ctx) {
  const key = String(e.cacheKey || '')
  return {
    id: ctx.localId('aiCache', key),
    hash: key.length > 16 ? key.slice(-16) : key,
    cacheKey: key,
    title: label('aiFeature', e.feature) || e.feature,
    feature: e.feature,
    hits: e.hits ?? 0,
    bytes: e.bytes ?? 0,
    size: fmtSize(e.bytes || 0),
    createdAt: fmtDateTime(e.createdAt),
    lastHitAt: fmtDateTime(e.lastHitAt),
    result: null,
  }
}

export function mapBackup(b, ctx) {
  return {
    id: ctx.localId('backups', b.id),
    rid: b.id,
    type: label('backupType', b.type),
    typeCode: b.type,
    status: label('taskStatus', b.status),
    statusCode: b.status,
    sizeBytes: b.sizeBytes ?? null,
    size: b.sizeBytes != null ? fmtSize(b.sizeBytes) : '',
    createdAt: fmtDateTime(b.createdAt),
    filename: b.artifactName || (String(b.id).endsWith('.db') ? b.id : `${b.id}.json`),
  }
}

export function mapSystemLog(l, ctx) {
  return {
    id: ctx.localId('systemLogs', l.id),
    rid: l.id,
    level: label('logLevel', l.level),
    action: l.action || '',
    module: moduleOfAction(l.action),
    content: l.message || '',
    userId: l.userId ? ctx.localId('users', l.userId) : null,
    createdAt: fmtDateTime(l.createdAt),
  }
}

export function mapAdminOverview(o) {
  return {
    totalUsers: o.totalUsers ?? 0,
    activeToday: o.activeToday ?? 0,
    activeWeek: o.activeWeek ?? 0,
    newUsersToday: o.newUsersToday ?? 0,
    totalEntries: o.totalEntries ?? 0,
    entriesToday: o.entriesToday ?? 0,
    pendingTasks: o.pendingTasks ?? 0,
    aiCalls: {
      count: o.aiCalls?.count ?? 0,
      tokens: o.aiCalls?.tokens ?? 0,
      cost: o.aiCalls?.cost ?? 0,
      cacheHitRate: o.aiCalls?.cacheHitRate ?? 0,
    },
    storageUsedBytes: o.storageUsedBytes ?? 0,
    storageUsed: fmtSize(o.storageUsedBytes || 0),
    trend: asArr(o.trend).map((d) => ({ date: fmtDay(d.date), entries: d.entries ?? 0, ai: d.ai ?? 0 })),
  }
}

// ---------------- 学生协同 / 家长只读 ----------------

/** E110 家长孩子行 与 E107 绑定行的公共部分 */
export function mapBinding(b, ctx) {
  return {
    id: ctx.localId('parentBindings', b.id),
    rid: b.id,
    parentId: b.parentId ? ctx.localId('users', b.parentId) : null,
    childId: b.studentId ? ctx.localId('users', b.studentId) : null,
    childRid: b.studentId || null,
    parentName: b.parentName || '',
    childName: b.studentName || '',
    status: label('bindingStatus', b.status),
    statusCode: b.status,
    createdAt: fmtDay(b.requestedAt),
    confirmedAt: b.confirmedAt ? fmtDay(b.confirmedAt) : '',
    revokedAt: b.revokedAt ? fmtDay(b.revokedAt) : '',
  }
}

export function mapChildRow(c, ctx) {
  const childId = ctx.localId('users', c.userId)
  return {
    id: childId,
    childId,
    rid: c.userId,
    name: c.name || `学生 #${c.userId}`,
    className: c.className || '未分班',
    grade: c.grade || '',
    bindingId: c.bindingId ? ctx.localId('parentBindings', c.bindingId) : null,
    boundAt: c.boundAt ? fmtDay(c.boundAt) : '',
    masteredRate: c.masteredRate ?? 0,
    pendingAssignments: c.pendingAssignments ?? 0,
    overdueReviews: c.overdueReviews ?? 0,
    totalEntries: c.overview?.totalEntries ?? 0,
    lastActivityAt: c.lastActivityAt ? fmtDay(c.lastActivityAt) : '',
  }
}

/**
 * E88 / E111 学生聚合 → 本地 studentSnapshots 行（清单 79/104 共用一份口径）
 * subjects/weak/practice 的二维数组形状与演示 seed 一致，页面派生逻辑不动。
 */
export function mapStudentSnapshot(o, ctx, extra = {}) {
  const studentId = o.student?.id ? ctx.localId('users', o.student.id) : extra.studentId ?? null
  return {
    studentId,
    rid: o.student?.id || extra.rid || null,
    name: o.student?.name || extra.name || '',
    className: extra.className || '',
    totalEntries: o.totalEntries ?? 0,
    masteredCount: o.masteredCount ?? 0,
    subjects: asArr(o.subjectDist).map((d) => [label('subject', d.subject), d.count ?? 0, d.mastered ?? 0]),
    weak: asArr(o.weakTopics).map((w) => [w.tag || w.name, w.count ?? w.entryCount ?? 0, w.wrong ?? w.count ?? w.entryCount ?? 0]),
    practiceTotal: o.practiceTotal ?? 0,
    practiceRight: o.practiceRight ?? 0,
    accuracy: o.accuracy ?? 0,
    review: {
      dueToday: o.dueReviews ?? 0,
      overdue: o.overdueReviews ?? 0,
      weekTotal: o.review?.weekTotal ?? (o.dueReviews ?? 0),
      weekDone: o.review?.weekDone ?? 0,
    },
    trend14: asArr(o.trend14).map((t) => ({ date: fmtDay(t.date), count: t.count ?? 0 })),
    assignments: asArr(o.assignments).map((a) => ({
      assignmentId: a.assignmentId ? ctx.localId('assignments', a.assignmentId) : null,
      title: a.title || '',
      subject: a.subject ? label('subject', a.subject) : '',
      deadline: fmtDay(a.deadline),
      status: label('viewStatus', a.status),
      rawStatus: a.status,
      score: a.score ?? null,
    })),
  }
}

/** E89 班级概览 → 清单 79 的教师视角聚合 */
export function mapClassOverview(o, ctx) {
  return {
    class: mapClass(o.class, ctx),
    classCount: o.classCount ?? 0,
    studentCount: o.studentCount ?? 0,
    totalEntries: o.totalEntries ?? 0,
    masteredCount: o.masteredCount ?? 0,
    masteredRate: o.masteredRate ?? 0,
    submissionRate: o.submissionRate ?? 0,
    pendingGrading: o.pendingGrading ?? 0,
    lateCount: o.lateCount ?? 0,
    ranking: asArr(o.ranking).map((r) => ({
      studentId: ctx.localId('users', r.userId),
      rid: r.userId,
      name: r.name || '',
      totalEntries: r.totalEntries ?? 0,
      masteredRate: r.masteredRate ?? 0,
      submissionRate: r.submissionRate ?? 0,
    })),
    weakTopics: asArr(o.weakTopics).map((w) => ({ topic: w.tag, total: w.entryCount ?? w.count ?? 0, wrong: w.wrong ?? w.entryCount ?? w.count ?? 0 })),
    assignments: asArr(o.assignments).map((a) => ({
      ...mapAssignmentStats(a, ctx),
      assignmentId: a.assignmentId ? ctx.localId('assignments', a.assignmentId) : null,
      assignmentRid: a.assignmentId || null,
    })),
  }
}

/** E112 家长复习进度（日历口径由服务端给出，前端只格式化） */
export function mapReviewProgress(o, ctx) {
  return {
    year: o.year,
    month: o.month,
    monthNumber: o.month,
    firstWeekday: o.firstWeekday ?? 0,
    daysInMonth: o.daysInMonth ?? 0,
    cells: asArr(o.cells).map((c) => ({
      date: fmtDay(c.date),
      day: c.day,
      due: c.due ?? 0,
      done: c.done ?? 0,
      isToday: !!c.isToday,
      isPast: !!c.isPast,
    })),
    dueToday: o.dueToday ?? 0,
    overdue: o.overdue ?? 0,
    weekDone: o.weekDone ?? 0,
    weekDue: o.weekDue ?? 0,
    weekRate: o.weekRate ?? 0,
    weekRateText: `${o.weekRate ?? 0}%`,
    upcomingCount: o.upcomingCount ?? 0,
    upcomingDays: o.upcomingDays ?? 0,
    weakTopics: asArr(o.weakTopics).map((w) => ({ topic: w.tag, count: w.count ?? 0, total: w.count ?? 0, wrong: w.count ?? 0 })),
    childId: ctx.childId ?? null,
  }
}

/** E113 家长作业情况 */
export function mapChildHomework(o, ctx) {
  return {
    rows: asArr(o.items).map((v) => ({
      ...mapAssignmentView(v, ctx),
      submission: v.submission ? mapSubmission(v.submission, ctx) : null,
    })),
    total: o.total ?? 0,
    subjects: asArr(o.subjects).map((s) => label('subject', s)),
    summary: {
      total: o.summary?.total ?? 0,
      submitted: o.summary?.submitted ?? 0,
      graded: o.summary?.graded ?? 0,
      late: o.summary?.late ?? 0,
      avgScore: o.summary?.avgScore ?? null,
    },
  }
}

/** E60/E61 导入导出任务（DataTask） */
export function mapDataTask(t, ctx) {
  if (!t) return null
  return {
    id: ctx.localId('dataTasks', t.id),
    rid: t.id,
    type: t.type,
    status: label('taskStatus', t.status),
    statusCode: t.status,
    progress: t.progress ?? 0,
    sizeBytes: t.sizeBytes ?? null,
    size: t.sizeBytes != null ? fmtSize(t.sizeBytes) : '',
    filename: t.artifactName || '',
    error: t.errorCode || '',
    createdAt: fmtDateTime(t.createdAt),
    completedAt: t.completedAt ? fmtDateTime(t.completedAt) : '',
  }
}

/** GET /api/dashboard（首页统计卡 + 今日复习 + 最近错题） */
export function mapDashboard(d, ctx) {
  return {
    stats: {
      totalEntries: d.stats?.totalEntries ?? 0,
      weeklyNew: d.stats?.weeklyNew ?? 0,
      todayReviewCount: d.stats?.todayReviewCount ?? 0,
      masteryRate: d.stats?.masteryRate ?? 0,
      practiceTotal: d.stats?.practiceTotal ?? 0,
      accuracy: d.stats?.accuracy ?? 0,
    },
    todayReview: {
      count: d.todayReview?.count ?? 0,
      groups: asArr(d.todayReview?.groups).map((g) => ({ subject: label('subject', g.subject), count: g.count ?? 0 })),
      progress: d.todayReview?.progress ?? 0,
    },
    recentEntries: asArr(d.recentEntries).map((e) => ({
      id: ctx.localId('questions', e.id),
      rid: e.id,
      stem: e.stem || '',
      subject: e.subject ? label('subject', e.subject) : '综合',
      mastery: label('mastery', e.mastery),
      date: fmtDay(e.createdAt),
    })),
    uploadMethods: asArr(d.uploadMethods).map((m) => ({ key: m.key, name: m.name, enabled: !!m.enabled })),
  }
}

/** E40 今日复习 / E41 复习排期 */
export function mapTodayReview(t, ctx) {
  return {
    todayCount: t.todayCount ?? 0,
    todayDone: t.todayDone ?? 0,
    progress: t.progress ?? 0,
    items: asArr(t.items).map((i) => ({
      entryId: ctx.localId('questions', i.entryId),
      entryRid: i.entryId,
      stem: i.stem || '',
      reviewStage: i.reviewStage ?? 0,
      lastResult: i.lastResult ? label('practiceResult', i.lastResult) : '',
      nextReviewAt: i.nextReviewAt ? fmtDay(i.nextReviewAt) : '',
    })),
  }
}

export function mapReviewPlan(p) {
  return asArr(p.items).map((i) => ({ date: fmtDay(i.date), count: i.count ?? 0, entryIds: asArr(i.entryIds) }))
}

export function mapStatsOverview(s) {
  return {
    totalEntries: s.totalEntries ?? 0,
    weeklyNew: s.weeklyNew ?? 0,
    masteryRate: s.masteryRate ?? 0,
    accuracy: s.accuracy ?? 0,
    tagCount: s.tagCount ?? 0,
    practiceTotal: s.practiceTotal ?? 0,
  }
}

export function mapTrend(t) {
  return asArr(t.items).map((i) => ({ date: fmtDay(i.date), count: i.count ?? 0 }))
}

export function mapBySubject(t) {
  return asArr(t.items).map((i) => ({ subject: label('subject', i.subject), count: i.count ?? 0 }))
}

export function mapByDifficulty(t) {
  return asArr(t.items).map((i) => ({
    difficulty: label('difficulty', i.difficulty),
    difficultyCode: i.difficulty,
    answered: i.answered ?? 0,
    correct: i.correct ?? 0,
    accuracy: i.accuracy ?? 0,
  }))
}

export { NB_PALETTE, rate1, jsonOrNull }
