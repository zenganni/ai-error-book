// 协同域服务（ENG-002 V2.2 §3.9–§3.10）：加入码、派生状态、聚合口径。
// 派生值（AssignmentViewStatus / rate / daysLeft）一律不落库，读取时计算，见 §4.3。
const prisma = require('../prisma')
const { errByCode } = require('../utils/response')

const SUBJECTS = ['MATH', 'ENGLISH', 'CHINESE', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'HISTORY', 'GEOGRAPHY', 'POLITICS', 'GENERAL']
const CLASS_STATUSES = ['ACTIVE', 'ARCHIVED']
const ASSIGNMENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED']
const VERDICTS = ['CORRECT', 'WRONG']

// ————————————————————————————————— 基础工具

/** 6 位数字加入码 */
function randomCode() {
  let s = ''
  for (let i = 0; i < 6; i++) s += Math.floor(Math.random() * 10)
  return s
}

/** 生成库内未占用的班级码（唯一约束 uq_classes_code） */
async function uniqueClassCode() {
  for (let i = 0; i < 10; i++) {
    const code = randomCode()
    const hit = await prisma.class.findUnique({ where: { code } })
    if (!hit) return code
  }
  throw errByCode('COMMON_CONFLICT', '加入码生成失败，请重试')
}

function round1(n) {
  return Math.round(n * 10) / 10
}

function pct(part, whole) {
  return whole ? round1((part / whole) * 100) : 0
}

/** 'YYYY-MM-DD' → 本地零点的 Date；带时间的 ISO 串按原样解析 */
function parseDateInput(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim())
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Date → 本地 'YYYY-MM-DD'（契约里 deadline 是 date 口径） */
function dateOnly(value) {
  const d = new Date(value)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 日期 + 'HH:mm' → 当日本地截止时刻 */
function effectiveDeadline(deadline, deadlineTime = '23:59') {
  const d = new Date(deadline)
  const [h, mi] = String(deadlineTime || '23:59').split(':').map((v) => Number(v) || 0)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, mi, 0, 0)
}

function startOfDay(value) {
  const d = new Date(value)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function parseJsonArray(text) {
  if (typeof text !== 'string' || !text) return []
  try {
    const v = JSON.parse(text)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

// ————————————————————————————————— 派生状态

/**
 * 学生/家长视角的作业状态派生（AssignmentViewStatus，不落库）：
 * 有提交行 → GRADED / LATE / SUBMITTED；无提交行 → 已过期 MISSING，否则 PENDING。
 */
function deriveView(assignment, submission, now = new Date()) {
  const deadlineAt = effectiveDeadline(assignment.deadline, assignment.deadlineTime)
  const past = deadlineAt.getTime() <= now.getTime()
  const late = !!submission?.isLate
  let status
  if (submission) status = submission.status === 'GRADED' ? 'GRADED' : (late ? 'LATE' : 'SUBMITTED')
  else status = past ? 'MISSING' : 'PENDING'
  return {
    status,
    late,
    missing: !submission && past,
    past,
    daysLeft: Math.ceil((deadlineAt.getTime() - now.getTime()) / 86400000),
    deadlineAt,
    editable: submission
      ? (!!assignment.allowResubmit && submission.status !== 'GRADED')
      : assignment.status !== 'DRAFT',
  }
}

// ————————————————————————————————— 序列化

function imageRowUrl(assignmentId, studentId, imageId) {
  return `/api/assignments/${assignmentId}/submissions/${studentId}/images/${imageId}/raw`
}

function imageOut(img, assignmentId, studentId) {
  return {
    imageId: img.id,
    name: img.fileName ?? null,
    size: img.sizeBytes,
    width: img.width ?? null,
    height: img.height ?? null,
    compressed: img.compressed,
    url: imageRowUrl(assignmentId, studentId, img.id),
  }
}

/** Submission（含 images / student 关联）→ 契约 Submission */
function submissionOut(sub, { withItems = true } = {}) {
  if (!sub) return null
  const images = (sub.images || []).map((i) => imageOut(i, sub.assignmentId, sub.studentId))
  return {
    id: sub.id,
    assignmentId: sub.assignmentId,
    studentId: sub.studentId,
    studentName: sub.student?.name ?? null,
    status: sub.status,
    score: sub.score ?? null,
    comment: sub.teacherComment ?? null,
    text: sub.text ?? null,
    late: sub.isLate,
    resubmitCount: sub.resubmitCount,
    submittedAt: sub.submittedAt,
    gradedAt: sub.gradedAt ?? null,
    images,
    ...(withItems ? { items: parseJsonArray(sub.gradingItems) } : {}),
  }
}

function classOut(klass, extra = {}) {
  if (!klass) return null
  return {
    id: klass.id,
    name: klass.name,
    code: klass.code,
    teacher: { id: klass.teacher?.id ?? klass.teacherId, name: klass.teacher?.name ?? null },
    subject: klass.subject ?? null,
    grade: klass.grade ?? null,
    stage: klass.stage ?? null,
    studentCount: klass.studentCount ?? 0,
    status: klass.status,
    createdAt: klass.createdAt,
    updatedAt: klass.updatedAt,
    ...extra,
  }
}

function assignmentOut(a, extra = {}) {
  return {
    id: a.id,
    title: a.title,
    subject: a.subject ?? null,
    description: a.description ?? null,
    requirement: a.requirement ?? null,
    classIds: extra.classIds ?? [],
    classNames: extra.classNames ?? [],
    deadline: dateOnly(a.deadline),
    deadlineTime: a.deadlineTime,
    allowResubmit: a.allowResubmit,
    status: a.status,
    createdBy: a.author ? { id: a.author.id, name: a.author.name } : { id: a.createdBy, name: null },
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    ...extra,
  }
}

// ————————————————————————————————— 成员 / 计数

async function studentIdsOfClasses(classIds) {
  if (!classIds.length) return []
  const rows = await prisma.classMember.findMany({
    where: { classId: { in: classIds }, role: 'STUDENT' },
    select: { userId: true },
  })
  return [...new Set(rows.map((r) => r.userId))]
}

async function studentCountOfClass(classId) {
  return prisma.classMember.count({ where: { classId, role: 'STUDENT' } })
}

/** 教师（或 ADMIN）可见的班级 id */
async function teachingClassIds(userId, role) {
  if (role === 'ADMIN') return (await prisma.class.findMany({ select: { id: true } })).map((c) => c.id)
  const rows = await prisma.classMember.findMany({ where: { userId, role: 'TEACHER' }, select: { classId: true } })
  return rows.map((r) => r.classId)
}

/** 作业关联的班级（含 id 列表与名称列表） */
async function assignmentClassLinks(assignmentId) {
  const links = await prisma.assignmentClass.findMany({
    where: { assignmentId },
    include: { klass: { select: { id: true, name: true } } },
  })
  return { classIds: links.map((l) => l.klass.id), classNames: links.map((l) => l.klass.name) }
}

// ————————————————————————————————— 单作业统计

const BANDS = [['0-59', 0, 59], ['60-79', 60, 79], ['80-100', 80, 100]]

/**
 * AssignmentStats（E93 列表内嵌 / E103 独立端点 / E89 概览作业卡）。
 * detail=true 附 scoreBands 与逐学生明细。
 */
async function assignmentStats(assignment, { detail = false } = {}) {
  const classIds = (await prisma.assignmentClass.findMany({ where: { assignmentId: assignment.id }, select: { classId: true } })).map((l) => l.classId)
  // 同一学生跨多个受布置班级时只算一次，避免提交率与未提交数被重复计数
  const ids = [...new Set(await studentIdsOfClasses(classIds))]
  const submissions = await prisma.assignmentSubmission.findMany({
    where: { assignmentId: assignment.id },
    include: { student: { select: { id: true, name: true } } },
    orderBy: { submittedAt: 'desc' },
  })
  // 未提交学生没有 submission 行，姓名只能从班级成员表补齐（教师端名单要显示全量学生）
  const memberRows = classIds.length
    ? await prisma.classMember.findMany({
      where: { classId: { in: classIds }, role: 'STUDENT' },
      select: { userId: true, user: { select: { name: true } } },
    })
    : []
  const nameById = new Map(memberRows.map((m) => [m.userId, m.user?.name ?? null]))
  // 只统计当前在册学生：移出班级后的历史提交仍保留，但不再计入本班提交率
  const scoped = submissions.filter((s) => ids.includes(s.studentId))
  const byStudent = new Map(scoped.map((s) => [s.studentId, s]))
  const graded = scoped.filter((s) => s.status === 'GRADED')
  const scores = graded.map((s) => s.score).filter((v) => typeof v === 'number')
  const stats = {
    assignmentId: assignment.id,
    title: assignment.title,
    total: ids.length,
    submitted: scoped.length,
    unsubmitted: Math.max(0, ids.length - scoped.length),
    late: scoped.filter((s) => s.isLate).length,
    graded: graded.length,
    // 待批 = 已提交且尚未批改；LATE 同样需要教师批改
    pending: scoped.filter((s) => s.status !== 'GRADED').length,
    rate: pct(scoped.length, ids.length),
    avgScore: scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
  }
  if (!detail) return stats
  return {
    ...stats,
    scoreBands: BANDS.map(([band, lo, hi]) => ({
      band,
      count: scores.filter((v) => v >= lo && v <= hi).length,
    })),
    students: ids.map((id) => {
      const sub = byStudent.get(id)
      return {
        studentId: id,
        name: sub?.student?.name ?? nameById.get(id) ?? null,
        submitted: !!sub,
        late: !!sub?.isLate,
        score: sub?.score ?? null,
      }
    }),
  }
}

// ————————————————————————————————— 学生学习明细

/** 单学生学习快照（E88 教师下钻 / E111 家长只读复用） */
async function studentLearnDetail(userId, { classId = null, withRanking = true } = {}) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, role: true, stage: true } })
  if (!user) throw errByCode('COMMON_NOT_FOUND', '学生不存在')

  const entries = await prisma.wrongEntry.findMany({
    where: { userId },
    select: {
      subject: true,
      mastery: true,
      createdAt: true,
      nextReviewAt: true,
      tags: { select: { tag: { select: { name: true } } } },
    },
  })
  const totalEntries = entries.length
  const masteredCount = entries.filter((e) => e.mastery === 'MASTERED').length

  const subjectMap = new Map()
  entries.forEach((e) => {
    const key = e.subject || 'GENERAL'
    const row = subjectMap.get(key) || { count: 0, mastered: 0 }
    row.count += 1
    if (e.mastery === 'MASTERED') row.mastered += 1
    subjectMap.set(key, row)
  })

  const weakMap = new Map()
  entries.filter((e) => e.mastery !== 'MASTERED').forEach((e) => {
    e.tags.forEach((t) => {
      const name = t.tag?.name
      if (name) weakMap.set(name, (weakMap.get(name) || 0) + 1)
    })
  })

  const today = startOfDay(new Date())
  const tomorrowEnd = new Date(today.getTime() + 86400000 - 1)
  const dueEntries = entries.filter((e) => e.mastery !== 'MASTERED' && e.nextReviewAt)
  const dueReviews = dueEntries.filter((e) => new Date(e.nextReviewAt) <= tomorrowEnd).length
  const overdueReviews = dueEntries.filter((e) => new Date(e.nextReviewAt) < today).length

  const [practiceTotal, practiceRight] = await Promise.all([
    prisma.practiceRecord.count({ where: { userId, isCorrect: { not: null } } }),
    prisma.practiceRecord.count({ where: { userId, isCorrect: true } }),
  ])

  const trend14 = []
  for (let i = 13; i >= 0; i--) {
    const day = dateOnly(new Date(today.getTime() - i * 86400000))
    trend14.push({ date: day, count: entries.filter((e) => dateOnly(e.createdAt) === day).length })
  }

  // 逐作业：该生所在班（或指定班）投放的全部作业
  const memberRows = await prisma.classMember.findMany({
    where: { userId, ...(classId ? { classId } : {}) },
    select: { classId: true },
  })
  const linkClassIds = memberRows.map((r) => r.classId)
  const links = linkClassIds.length
    ? await prisma.assignmentClass.findMany({ where: { classId: { in: linkClassIds } }, select: { assignmentId: true } })
    : []
  const assignmentIds = [...new Set(links.map((l) => l.assignmentId))]
  const assignments = assignmentIds.length
    ? await prisma.assignment.findMany({ where: { id: { in: assignmentIds }, status: { not: 'DRAFT' } }, orderBy: { deadline: 'desc' } })
    : []
  const subs = assignments.length
    ? await prisma.assignmentSubmission.findMany({ where: { assignmentId: { in: assignmentIds }, studentId: userId } })
    : []
  const subByAssignment = new Map(subs.map((s) => [s.assignmentId, s]))

  let classRanking = null
  if (withRanking && classId) {
    const overview = await teachingOverview(classId, { light: true })
    const idx = overview.ranking.findIndex((r) => r.userId === userId)
    classRanking = idx >= 0 ? idx + 1 : null
  }

  return {
    student: { id: user.id, name: user.name },
    totalEntries,
    masteredCount,
    masteredRate: pct(masteredCount, totalEntries),
    subjectDist: [...subjectMap.entries()].map(([subject, row]) => ({ subject, count: row.count, mastered: row.mastered })).sort((a, b) => b.count - a.count),
    practiceTotal,
    practiceRight,
    accuracy: pct(practiceRight, practiceTotal),
    dueReviews,
    overdueReviews,
    weakTopics: [...weakMap.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    trend14,
    assignments: assignments.map((a) => {
      const sub = subByAssignment.get(a.id) ?? null
      return {
        assignmentId: a.id,
        title: a.title,
        subject: a.subject ?? null,
        deadline: dateOnly(a.deadline),
        status: deriveView(a, sub).status,
        score: sub?.score ?? null,
      }
    }),
    classRanking,
  }
}

// ————————————————————————————————— 教学概览

/** TeachingOverview（E89）：一页一聚合 */
async function teachingOverview(classId, { light = false } = {}) {
  const klass = await prisma.class.findUnique({
    where: { id: classId },
    include: { teacher: { select: { id: true, name: true } } },
  })
  if (!klass) throw errByCode('COMMON_NOT_FOUND', '班级不存在')

  const memberRows = await prisma.classMember.findMany({
    where: { classId, role: 'STUDENT' },
    include: { user: { select: { id: true, name: true, lastLoginAt: true } } },
    orderBy: { joinedAt: 'asc' },
  })
  const students = memberRows.map((m) => m.user)
  const ids = students.map((s) => s.id)

  const [classCount, entryStats, assignments] = await Promise.all([
    klass.teacherId
      ? prisma.classMember.count({ where: { userId: klass.teacherId, role: 'TEACHER' } })
      : Promise.resolve(0),
    ids.length
      ? prisma.wrongEntry.groupBy({ by: ['userId', 'mastery'], where: { userId: { in: ids } }, _count: { _all: true } })
      : Promise.resolve([]),
    prisma.assignment.findMany({
      where: { status: { not: 'DRAFT' }, classes: { some: { classId } } },
      orderBy: { deadline: 'desc' },
    }),
  ])

  const entryByStudent = new Map()
  ids.forEach((id) => entryByStudent.set(id, { total: 0, mastered: 0 }))
  entryStats.forEach((g) => {
    const row = entryByStudent.get(g.userId)
    if (!row) return
    row.total += g._count._all
    if (g.mastery === 'MASTERED') row.mastered += g._count._all
  })

  const assignmentIds = assignments.map((a) => a.id)
  const submissions = assignmentIds.length
    ? await prisma.assignmentSubmission.findMany({
        where: { assignmentId: { in: assignmentIds }, studentId: { in: ids } },
        select: { studentId: true, assignmentId: true, status: true, isLate: true, score: true },
      })
    : []
  const subByStudent = new Map()
  submissions.forEach((s) => subByStudent.set(s.studentId, (subByStudent.get(s.studentId) || 0) + 1))

  const totalEntries = [...entryByStudent.values()].reduce((sum, r) => sum + r.total, 0)
  const masteredCount = [...entryByStudent.values()].reduce((sum, r) => sum + r.mastered, 0)
  const expected = assignmentIds.length * ids.length

  const weakRows = ids.length
    ? await prisma.entryTag.findMany({
        where: { userId: { in: ids }, entry: { mastery: { not: 'MASTERED' } } },
        select: { tag: { select: { name: true } } },
      })
    : []
  const weakMap = new Map()
  weakRows.forEach((r) => {
    const name = r.tag?.name
    if (name) weakMap.set(name, (weakMap.get(name) || 0) + 1)
  })

  const body = {
    class: classOut(klass, { studentCount: students.length }),
    classCount,
    studentCount: students.length,
    totalEntries,
    masteredCount,
    masteredRate: pct(masteredCount, totalEntries),
    submissionRate: pct(submissions.length, expected),
    pendingGrading: submissions.filter((s) => s.status !== 'GRADED').length,
    lateCount: submissions.filter((s) => s.isLate).length,
    ranking: students
      .map((s) => {
        const row = entryByStudent.get(s.id) || { total: 0, mastered: 0 }
        return {
          userId: s.id,
          name: s.name,
          totalEntries: row.total,
          masteredRate: pct(row.mastered, row.total),
          submissionRate: pct(subByStudent.get(s.id) || 0, assignmentIds.length),
        }
      })
      .sort((a, b) => b.masteredRate - a.masteredRate || b.totalEntries - a.totalEntries),
    weakTopics: [...weakMap.entries()].map(([tag, entryCount]) => ({ tag, entryCount })).sort((a, b) => b.entryCount - a.entryCount).slice(0, 5),
  }
  if (light) return { ...body, assignments: [] }
  const statsRows = []
  for (const a of assignments) statsRows.push(await assignmentStats(a, { detail: true }))
  return { ...body, assignments: statsRows }
}

// ————————————————————————————————— 家长协同只读（E105–E114）

const BINDING_STATUSES = ['PENDING', 'CONFIRMED', 'REJECTED', 'REVOKED']

/** ParentBinding → 契约绑定对象（家长码属学生侧，见 ensureParentCode） */
function bindingOut(b) {
  return {
    id: b.id,
    parentId: b.parentId,
    studentId: b.studentId,
    parentName: b.parentName ?? b.parent?.name ?? null,
    studentName: b.student?.name ?? null,
    status: b.status,
    requestedAt: b.requestedAt,
    confirmedAt: b.confirmedAt ?? null,
    revokedAt: b.revokedAt ?? null,
  }
}

/**
 * E105 家长码：一人一码、6 位数字，首次读取时惰性生成并落库（users.parent_code 唯一）。
 * 解绑/重绑不改码——码是学生的对外标识，改动会让学生已经分享的码失效。
 */
async function ensureParentCode(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { parentCode: true } })
  if (!user) throw errByCode('COMMON_NOT_FOUND', '用户不存在')
  if (user.parentCode) return user.parentCode
  for (let i = 0; i < 10; i++) {
    const code = randomCode()
    const hit = await prisma.user.findUnique({ where: { parentCode: code }, select: { id: true } })
    if (hit) continue
    try {
      await prisma.user.update({ where: { id: userId }, data: { parentCode: code } })
      return code
    } catch {
      // 并发下两个学生同时命中同一码：唯一约束拒绝，换码重试
    }
  }
  throw errByCode('COMMON_CONFLICT', '家长码生成失败，请重试')
}

/** 孩子可见作业 + 本人提交（E113 列表 / E110·E114 待完成数共用） */
async function childAssignmentViews(userId) {
  const members = await prisma.classMember.findMany({ where: { userId }, select: { classId: true } })
  const classIds = members.map((m) => m.classId)
  if (!classIds.length) return []
  const rows = await prisma.assignment.findMany({
    where: { status: { not: 'DRAFT' }, classes: { some: { classId: { in: classIds } } } },
    include: {
      author: { select: { id: true, name: true } },
      submissions: { where: { studentId: userId }, include: { images: { orderBy: { orderNo: 'asc' } } } },
    },
    orderBy: { deadline: 'desc' },
  })
  return rows.map((a) => {
    const sub = a.submissions[0] || null
    return { a, sub, view: deriveView(a, sub) }
  })
}

/** 孩子所在班（取最早加入的在读班，家长界面只显示一个班级名） */
async function childClassInfo(userId) {
  const row = await prisma.classMember.findFirst({
    where: { userId, role: 'STUDENT', klass: { status: 'ACTIVE' } },
    include: { klass: { select: { id: true, name: true, grade: true } } },
    orderBy: { joinedAt: 'asc' },
  })
  return row ? row.klass : { id: null, name: null, grade: null }
}

/** 家长只读卡摘要（E110 overview / E114 children 共用） */
async function childSummary(userId) {
  const today = startOfDay(new Date())
  const [totalEntries, masteredCount, views, overdueReviews, lastEntry, lastLog, lastSub, lastLogin] = await Promise.all([
    prisma.wrongEntry.count({ where: { userId } }),
    prisma.wrongEntry.count({ where: { userId, mastery: 'MASTERED' } }),
    childAssignmentViews(userId),
    prisma.wrongEntry.count({ where: { userId, mastery: { not: 'MASTERED' }, nextReviewAt: { lt: today } } }),
    prisma.wrongEntry.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.reviewLog.findFirst({ where: { userId }, orderBy: { reviewedAt: 'desc' }, select: { reviewedAt: true } }),
    prisma.assignmentSubmission.findFirst({ where: { studentId: userId }, orderBy: { submittedAt: 'desc' }, select: { submittedAt: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { lastLoginAt: true } }),
  ])
  const stamps = [lastEntry?.createdAt, lastLog?.reviewedAt, lastSub?.submittedAt, lastLogin?.lastLoginAt]
    .filter(Boolean)
    .map((d) => new Date(d).getTime())
  return {
    totalEntries,
    masteredRate: pct(masteredCount, totalEntries),
    pendingAssignments: views.filter((v) => v.view.status === 'PENDING' || v.view.status === 'MISSING').length,
    overdueReviews,
    lastActivityAt: stamps.length ? new Date(Math.max(...stamps)) : null,
  }
}

/** 已 CONFIRMED 的孩子（E110 / E114）；ADMIN 兜底为全部有绑定的学生 */
async function confirmedChildren(userId, role) {
  const bindings = await prisma.parentBinding.findMany({
    where: { status: 'CONFIRMED', ...(role === 'ADMIN' ? {} : { parentId: userId }) },
    include: { student: { select: { id: true, name: true } } },
    orderBy: { confirmedAt: 'asc' },
  })
  const rows = []
  for (const b of bindings) {
    const [klass, summary] = await Promise.all([childClassInfo(b.studentId), childSummary(b.studentId)])
    rows.push({ binding: b, klass, summary })
  }
  return rows
}

/** E112 复习进度月历：due 取错题 nextReviewAt，done 取复习流水 reviewedAt */
async function reviewProgress(userId, year, month) {
  const monthStart = new Date(year, month - 1, 1)
  const monthEnd = new Date(year, month, 1)
  const today = startOfDay(new Date())
  const todayEnd = new Date(today.getTime() + 86400000)
  const weekStart = new Date(today.getTime() - 6 * 86400000)
  const upcomingStart = todayEnd
  const upcomingEnd = new Date(today.getTime() + 8 * 86400000)
  const dueBase = { userId, mastery: { not: 'MASTERED' }, nextReviewAt: { not: null } }

  const [monthEntries, weekEntries, upcomingEntries, overdue, dueToday, logs, weakRows] = await Promise.all([
    prisma.wrongEntry.findMany({
      where: { ...dueBase, nextReviewAt: { gte: monthStart, lt: monthEnd } },
      select: { nextReviewAt: true },
    }),
    prisma.wrongEntry.count({ where: { ...dueBase, nextReviewAt: { gte: weekStart, lt: todayEnd } } }),
    prisma.wrongEntry.findMany({
      where: { ...dueBase, nextReviewAt: { gte: upcomingStart, lt: upcomingEnd } },
      select: { nextReviewAt: true },
    }),
    prisma.wrongEntry.count({ where: { ...dueBase, nextReviewAt: { lt: today } } }),
    prisma.wrongEntry.count({ where: { ...dueBase, nextReviewAt: { gte: today, lt: todayEnd } } }),
    prisma.reviewLog.findMany({
      where: { userId, reviewedAt: { gte: (monthStart < weekStart ? monthStart : weekStart), lt: (monthEnd > upcomingEnd ? monthEnd : upcomingEnd) } },
      select: { reviewedAt: true },
    }),
    prisma.entryTag.findMany({
      where: { userId, entry: { mastery: { not: 'MASTERED' } } },
      select: { tag: { select: { name: true } } },
    }),
  ])

  const daysInMonth = new Date(year, month, 0).getDate()
  const doneByDay = new Map()
  logs.forEach((l) => {
    const key = dateOnly(l.reviewedAt)
    doneByDay.set(key, (doneByDay.get(key) || 0) + 1)
  })
  const dueByDay = new Map()
  monthEntries.forEach((e) => {
    const key = dateOnly(e.nextReviewAt)
    dueByDay.set(key, (dueByDay.get(key) || 0) + 1)
  })
  const todayKey = dateOnly(today)
  const cells = []
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    cells.push({
      date,
      day,
      due: dueByDay.get(date) || 0,
      done: doneByDay.get(date) || 0,
      isToday: date === todayKey,
      isPast: new Date(date).getTime() < today.getTime(),
    })
  }

  const weekDone = logs.filter((l) => {
    const t = new Date(l.reviewedAt).getTime()
    return t >= weekStart.getTime() && t < todayEnd.getTime()
  }).length
  const upcomingDaySet = new Set(upcomingEntries.map((e) => dateOnly(e.nextReviewAt)))
  const weakMap = new Map()
  weakRows.forEach((r) => {
    const name = r.tag?.name
    if (name) weakMap.set(name, (weakMap.get(name) || 0) + 1)
  })

  return {
    year,
    month,
    // 契约口径：0=周一（JS getDay 的 0=周日需右移一位）
    firstWeekday: (monthStart.getDay() + 6) % 7,
    daysInMonth,
    cells,
    dueToday,
    overdue,
    weekDone,
    weekDue: weekEntries,
    weekRate: pct(weekDone, weekEntries),
    upcomingCount: upcomingEntries.length,
    upcomingDays: upcomingDaySet.size,
    weakTopics: [...weakMap.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
  }
}

/** E113 作业情况：派生状态 + 提交摘要（图片只给 E100 鉴权 URL） */
async function childHomework(userId, { subject = null, status = null } = {}) {
  const all = await childAssignmentViews(userId)
  const subjects = [...new Set(all.filter((r) => r.a.subject).map((r) => r.a.subject))]
  const rows = all.filter((r) => {
    if (subject && r.a.subject !== subject) return false
    if (status && r.view.status !== status) return false
    return true
  })
  const scored = all.filter((r) => r.sub && r.sub.score != null)
  return {
    rows,
    all,
    subjects,
    summary: {
      total: all.length,
      submitted: all.filter((r) => !!r.sub).length,
      graded: all.filter((r) => r.view.status === 'GRADED').length,
      late: all.filter((r) => r.view.late || r.view.missing).length,
      avgScore: scored.length ? round1(scored.reduce((sum, r) => sum + r.sub.score, 0) / scored.length) : null,
    },
  }
}

module.exports = {
  SUBJECTS,
  CLASS_STATUSES,
  ASSIGNMENT_STATUSES,
  VERDICTS,
  BINDING_STATUSES,
  randomCode,
  uniqueClassCode,
  round1,
  pct,
  parseDateInput,
  dateOnly,
  effectiveDeadline,
  startOfDay,
  parseJsonArray,
  deriveView,
  submissionOut,
  imageOut,
  imageRowUrl,
  classOut,
  assignmentOut,
  studentIdsOfClasses,
  studentCountOfClass,
  teachingClassIds,
  assignmentClassLinks,
  assignmentStats,
  studentLearnDetail,
  teachingOverview,
  bindingOut,
  ensureParentCode,
  childAssignmentViews,
  childClassInfo,
  childSummary,
  confirmedChildren,
  reviewProgress,
  childHomework,
}
