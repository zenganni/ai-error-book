// 作业布置与提交路由（ENG-002 §3.10：E92–E104，清单 76/77/78/80/81）
const express = require('express')
const multer = require('multer')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const config = require('../config')
const prisma = require('../prisma')
const { ok, errors, parsePagination, listEnvelope, errByCode } = require('../utils/response')
const { withAuth } = require('../middleware/auth')
const { withClassTeacher, withClassMember, withParentOf, anyOf, assertWritableClass } = require('../middleware/guards')
const { audit } = require('../utils/audit')
const idempotency = require('../utils/idempotency')
const { assertTagIds, setEntryTags, addDays } = require('../services/entryHelpers')
const c = require('../services/collab')

const router = express.Router()
const meRouter = express.Router()

const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp']
const MAX_IMAGES = 9
const VIEW_STATUSES = ['PENDING', 'SUBMITTED', 'GRADED', 'LATE', 'MISSING']

fs.mkdirSync(config.UPLOAD_DIR, { recursive: true })

const uploadImages = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, config.UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.png'
      cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`)
    },
  }),
  limits: { fileSize: config.MAX_FILE_SIZE, files: MAX_IMAGES },
  fileFilter: (req, file, cb) => {
    if (!IMAGE_MIME.includes(file.mimetype)) {
      cb(errByCode('SUB_INVALID_IMAGE', `不支持的图片格式：${file.mimetype}`, { allowed: IMAGE_MIME }))
      return
    }
    cb(null, true)
  },
})

// ————————————————————————————————— 公共校验

function assertTitle(title) {
  if (!title || !String(title).trim()) throw errors.validation('title 不能为空', { field: 'title' })
  const trimmed = String(title).trim()
  if (trimmed.length > 50) throw errors.validation('作业标题长度需在 1–50 个字符之间', { field: 'title', max: 50 })
  return trimmed
}

function assertSubject(subject) {
  if (!c.SUBJECTS.includes(subject)) {
    throw errors.validation('subject 取值不在枚举内', { field: 'subject', allowed: c.SUBJECTS })
  }
  return subject
}

function assertDeadline(value) {
  const d = c.parseDateInput(value)
  if (!d) throw errors.validation('deadline 需为 ISO 8601 日期', { field: 'deadline' })
  return d
}

function assertDeadlineTime(value) {
  if (value === undefined || value === null || value === '') return '23:59'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value))) {
    throw errors.validation('deadlineTime 需为 HH:mm', { field: 'deadlineTime' })
  }
  return String(value)
}

/** 取作业（含班级关联与作者），不存在即 404 */
async function loadAssignment(id) {
  const a = await prisma.assignment.findUnique({
    where: { id },
    include: { author: { select: { id: true, name: true } } },
  })
  if (!a) throw errByCode('COMMON_NOT_FOUND', '作业不存在')
  return a
}

/** 教师端：当前用户可管理的班级 id（ADMIN 为全部） */
async function teacherClassIds(req) {
  return c.teachingClassIds(req.user.id, req.user.role)
}

/** 题目清单落库：按错题 id 顺序生成 orderNo */
async function replaceQuestions(tx, assignmentId, entryIds) {
  await tx.assignmentQuestion.deleteMany({ where: { assignmentId } })
  if (!entryIds.length) return
  const entries = await tx.wrongEntry.findMany({ where: { id: { in: entryIds } }, select: { id: true, stem: true } })
  const found = new Set(entries.map((e) => e.id))
  if (found.size !== entryIds.length) {
    throw errors.validation('部分 questionIds 不存在', { field: 'questionIds', missing: entryIds.filter((id) => !found.has(id)) })
  }
  let order = 0
  await tx.assignmentQuestion.createMany({
    data: entryIds.map((id) => {
      order += 1
      const entry = entries.find((e) => e.id === id)
      return { assignmentId, sourceEntryId: id, orderNo: order, text: entry.stem }
    }),
  })
}

// ————————————————————————————————— E92–E96 布置与管理

// E92 POST /api/assignments
router.post('/', withAuth, withClassTeacher({ from: 'bodyClassIds' }), async (req, res, next) => {
  try {
    assertWritableClass(req)
    const body = req.body || {}
    const title = assertTitle(body.title)
    const subject = assertSubject(body.subject)
    const deadline = assertDeadline(body.deadline)
    const deadlineTime = assertDeadlineTime(body.deadlineTime)
    const classIds = req.classIds
    if (classIds.length > 20) throw errors.validation('classIds 最多 20 个', { field: 'classIds', max: 20 })
    const questionIds = Array.isArray(body.questionIds) ? [...new Set(body.questionIds.filter(Boolean))] : []

    const created = await prisma.$transaction(async (tx) => {
      const a = await tx.assignment.create({
        data: {
          createdBy: req.user.id,
          title,
          subject,
          description: body.description ? String(body.description) : null,
          requirement: body.requirement ? String(body.requirement) : null,
          deadline,
          deadlineTime,
          allowResubmit: !!body.allowResubmit,
        },
      })
      await tx.assignmentClass.createMany({
        data: classIds.map((classId) => ({ assignmentId: a.id, classId })),
      })
      await replaceQuestions(tx, a.id, questionIds)
      return a
    })
    const total = (await c.studentIdsOfClasses(classIds)).length
    const links = await c.assignmentClassLinks(created.id)
    await audit({ userId: req.user.id, action: 'ASSIGNMENT_CREATE', targetType: 'assignment', targetId: created.id, message: `布置作业「${title}」`, req })
    ok(res, c.assignmentOut(created, { ...links, total, submitted: 0 }), 201)
  } catch (e) {
    next(e)
  }
})

// E93 GET /api/assignments
router.get('/', withAuth, async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const order = req.query.order === 'asc' ? 'asc' : 'desc'
    const mine = await teacherClassIds(req)
    if (req.query.classId) {
      if (!mine.includes(String(req.query.classId))) throw errByCode('CLS_NOT_TEACHER', '需要该班级的教师身份')
    }
    const where = { classes: { some: { classId: { in: req.query.classId ? [String(req.query.classId)] : mine } } } }
    if (req.query.status) {
      if (!c.ASSIGNMENT_STATUSES.includes(String(req.query.status))) {
        throw errors.validation('status 取值不在枚举内', { field: 'status', allowed: c.ASSIGNMENT_STATUSES })
      }
      where.status = String(req.query.status)
    }
    if (req.query.subject) where.subject = String(req.query.subject)
    if (req.query.q) where.title = { contains: String(req.query.q) }

    const [rows, total] = await Promise.all([
      prisma.assignment.findMany({
        where,
        include: {
          author: { select: { id: true, name: true } },
          classes: { include: { klass: { select: { id: true, name: true } } } },
          questions: { orderBy: { orderNo: 'asc' } },
        },
        orderBy: { deadline: order },
        skip: offset,
        take: pageSize,
      }),
      prisma.assignment.count({ where }),
    ])
    const items = []
    for (const a of rows) {
      const links = a.classes.map((l) => l.klass)
      const stats = await c.assignmentStats(a, { detail: false })
      items.push(c.assignmentOut(a, {
        classIds: links.map((l) => l.id),
        classNames: links.map((l) => l.name),
        questions: a.questions.map((q) => ({ id: q.id, orderNo: q.orderNo, text: q.text, imageId: q.imageId })),
        submitted: stats.submitted,
        total: stats.total,
        stats,
      }))
    }
    ok(res, listEnvelope(items, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E94 GET /api/assignments/{id}
router.get('/:id', withAuth, withClassMember({ from: 'assignmentId' }), async (req, res, next) => {
  try {
    const a = await prisma.assignment.findUnique({
      where: { id: req.params.id },
      include: {
        author: { select: { id: true, name: true } },
        classes: { include: { klass: { select: { id: true, name: true } } } },
        questions: { orderBy: { orderNo: 'asc' } },
      },
    })
    if (!a) throw errByCode('COMMON_NOT_FOUND', '作业不存在')
    const links = a.classes.map((l) => l.klass)
    const isTeacher = req.myClassRole === 'TEACHER' || req.user.role === 'ADMIN'
    const base = c.assignmentOut(a, { classIds: links.map((l) => l.id), classNames: links.map((l) => l.name) })
    delete base.questions
    const payload = {
      ...base,
      questions: a.questions.map((q) => ({ id: q.id, orderNo: q.orderNo, text: q.text, imageId: q.imageId })),
      stats: isTeacher ? await c.assignmentStats(a, { detail: true }) : null,
      mySubmission: null,
    }
    if (!isTeacher) {
      const sub = await prisma.assignmentSubmission.findUnique({
        where: { assignmentId_studentId: { assignmentId: a.id, studentId: req.user.id } },
        include: { student: { select: { name: true } }, images: { orderBy: { orderNo: 'asc' } } },
      })
      payload.mySubmission = sub ? c.submissionOut(sub) : null
      payload.view = c.deriveView(a, sub)
      delete payload.view.deadlineAt
    }
    ok(res, payload)
  } catch (e) {
    next(e)
  }
})

// E95 PATCH /api/assignments/{id}
router.patch('/:id', withAuth, withClassTeacher({ from: 'assignmentId' }), async (req, res, next) => {
  try {
    assertWritableClass(req)
    const a = await loadAssignment(req.params.id)
    const body = req.body || {}
    const data = {}
    if (body.title !== undefined) data.title = assertTitle(body.title)
    if (body.subject !== undefined) data.subject = assertSubject(body.subject)
    if (body.description !== undefined) data.description = body.description == null ? null : String(body.description)
    if (body.requirement !== undefined) data.requirement = body.requirement == null ? null : String(body.requirement)
    if (body.allowResubmit !== undefined) data.allowResubmit = !!body.allowResubmit
    if (body.status !== undefined) {
      if (!c.ASSIGNMENT_STATUSES.includes(body.status)) {
        throw errors.validation('status 取值不在枚举内', { field: 'status', allowed: c.ASSIGNMENT_STATUSES })
      }
      data.status = body.status
    }
    const touchesDeadline = body.deadline !== undefined || body.deadlineTime !== undefined
    if (body.deadline !== undefined) data.deadline = assertDeadline(body.deadline)
    if (body.deadlineTime !== undefined) data.deadlineTime = assertDeadlineTime(body.deadlineTime)

    if (touchesDeadline) {
      const submitted = await prisma.assignmentSubmission.count({ where: { assignmentId: a.id } })
      // 已有提交时改截止时间属破坏性操作，需前端二次确认后带 confirm=true 重发
      if (submitted && body.confirm !== true) {
        throw errByCode('COMMON_CONFLICT', `该作业已有 ${submitted} 份提交，改截止时间需二次确认`, {
          reason: 'DEADLINE_CHANGE_AFTER_SUBMIT',
          submitted,
        })
      }
    }
    if (!Object.keys(data).length && body.questionIds === undefined) throw errors.validation('无待更新字段')

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.assignment.update({ where: { id: a.id }, data })
      if (Array.isArray(body.questionIds)) {
        await replaceQuestions(tx, a.id, [...new Set(body.questionIds.filter(Boolean))])
      }
      return row
    })
    const links = await c.assignmentClassLinks(updated.id)
    ok(res, c.assignmentOut(updated, links))
  } catch (e) {
    next(e)
  }
})

// E96 DELETE /api/assignments/{id}
router.delete('/:id', withAuth, withClassTeacher({ from: 'assignmentId' }), async (req, res, next) => {
  try {
    const submissionCount = await prisma.assignmentSubmission.count({ where: { assignmentId: req.params.id } })
    if (submissionCount) {
      throw errByCode('COMMON_CONFLICT', '作业已有提交记录，不能删除', { submissionCount })
    }
    await prisma.assignment.delete({ where: { id: req.params.id } })
    await audit({ userId: req.user.id, action: 'ASSIGNMENT_DELETE', targetType: 'assignment', targetId: req.params.id, message: '删除作业', req })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// ————————————————————————————————— E97 学生作业列表

function studentItem(a, sub, view) {
  return {
    id: a.id,
    title: a.title,
    subject: a.subject ?? null,
    description: a.description ?? null,
    teacher: a.author?.name ?? null,
    className: a.classes?.[0]?.klass?.name ?? null,
    deadline: c.dateOnly(a.deadline),
    deadlineTime: a.deadlineTime,
    allowResubmit: a.allowResubmit,
    status: view.status,
    late: view.late,
    missing: view.missing,
    past: view.past,
    daysLeft: view.daysLeft,
    editable: view.editable,
    submission: sub
      ? {
        id: sub.id,
        status: sub.status,
        score: sub.score ?? null,
        comment: sub.teacherComment ?? null,
        submittedAt: sub.submittedAt,
        imageCount: sub._images ?? 0,
      }
      : null,
  }
}

async function loadStudentAssignments(studentId, { classId = null, status = null, subject = null } = {}) {
  const memberRows = await prisma.classMember.findMany({ where: { userId: studentId }, select: { classId: true } })
  let classIds = memberRows.map((r) => r.classId)
  if (classId) {
    if (!classIds.includes(String(classId))) throw errByCode('ASG_NOT_MEMBER', '不是该班级成员')
    classIds = [String(classId)]
  }
  if (!classIds.length) return { rows: [] }
  const where = { status: { not: 'DRAFT' }, classes: { some: { classId: { in: classIds } } } }
  if (subject) where.subject = String(subject)
  const rows = await prisma.assignment.findMany({
    where,
    include: {
      submissions: { where: { studentId }, include: { images: { select: { id: true } } } },
      classes: { include: { klass: { select: { name: true } } } },
      author: { select: { name: true } },
    },
    orderBy: { deadline: 'desc' },
  })
  const view = rows.map((a) => {
    const sub = a.submissions[0] || null
    if (sub) sub._images = sub.images.length
    return { a, sub, view: c.deriveView(a, sub) }
  })
  const filtered = status ? view.filter((v) => v.view.status === status) : view
  return { rows: filtered }
}

// E97 GET /api/me/assignments
meRouter.get('/assignments', withAuth, async (req, res, next) => {
  try {
    const { page, pageSize } = parsePagination(req)
    if (req.query.status && !VIEW_STATUSES.includes(String(req.query.status))) {
      throw errors.validation('status 取值不在枚举内', { field: 'status', allowed: VIEW_STATUSES })
    }
    const { rows } = await loadStudentAssignments(req.user.id, {
      classId: req.query.classId,
      status: req.query.status ? String(req.query.status) : null,
      subject: req.query.subject ? String(req.query.subject) : null,
    })
    const counters = { total: rows.length, pending: 0, submitted: 0, graded: 0, late: 0, missing: 0 }
    rows.forEach((r) => {
      if (r.view.status === 'PENDING') counters.pending += 1
      else if (r.view.status === 'SUBMITTED') counters.submitted += 1
      else if (r.view.status === 'GRADED') counters.graded += 1
      else if (r.view.status === 'LATE') counters.late += 1
      else if (r.view.status === 'MISSING') counters.missing += 1
    })
    const items = rows.slice((page - 1) * pageSize, page * pageSize).map((r) => studentItem(r.a, r.sub, r.view))
    ok(res, { ...listEnvelope(items, rows.length, page, pageSize), counters })
  } catch (e) {
    next(e)
  }
})

// ————————————————————————————————— E98–E104 提交 / 批改 / 回收

// E98 GET /api/assignments/{id}/submissions
router.get('/:id/submissions', withAuth, anyOf(withClassTeacher({ from: 'assignmentId' }), withParentOf({ from: 'queryStudentId' })), async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = { assignmentId: req.params.id }
    if (req.query.studentId) where.studentId = String(req.query.studentId)
    if (req.query.status) {
      if (!['SUBMITTED', 'GRADED'].includes(String(req.query.status))) {
        throw errors.validation('status 取值不在枚举内', { field: 'status', allowed: ['SUBMITTED', 'GRADED'] })
      }
      where.status = String(req.query.status)
    }
    const single = !!req.query.studentId
    const [rows, total] = await Promise.all([
      prisma.assignmentSubmission.findMany({
        where,
        include: { student: { select: { name: true } }, images: { orderBy: { orderNo: 'asc' } } },
        orderBy: { submittedAt: 'desc' },
        skip: offset,
        take: pageSize,
      }),
      prisma.assignmentSubmission.count({ where }),
    ])
    ok(res, listEnvelope(rows.map((s) => c.submissionOut(s, { withItems: single })), total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E99 POST /api/assignments/{id}/submissions（multipart，Idempotency-Key 必填）
router.post('/:id/submissions', withAuth, withClassMember({ from: 'assignmentId' }), uploadImages.array('images', MAX_IMAGES), async (req, res, next) => {
  try {
    const idemKey = req.header('Idempotency-Key')
    if (!idemKey) throw errors.validation('缺少 Idempotency-Key 请求头', { field: 'Idempotency-Key' })
    const hit = idempotency.replay(req.user.id, idemKey)
    if (hit) {
      // 回放请求不再入库，multer 已落盘的临时图需回收，否则 uploads 目录只增不减
      dropUploads(req)
      return res.status(hit.status).json(hit.body)
    }

    assertWritableClass(req)
    if (req.myClassRole === 'TEACHER') throw errByCode('COMMON_FORBIDDEN', '教师身份不可提交作业', { role: req.myClassRole })

    const a = await loadAssignment(req.params.id)
    if (a.status === 'CLOSED') throw errByCode('COMMON_CONFLICT', '作业已关闭，不再接收提交', { reason: 'ASSIGNMENT_CLOSED' })

    const text = String((req.body || {}).text || '').trim()
    const files = req.files || []
    if (!text && !files.length) throw errors.validation('请至少上传图片或填写作答内容', { field: 'text' })

    const exist = await prisma.assignmentSubmission.findUnique({
      where: { assignmentId_studentId: { assignmentId: a.id, studentId: req.user.id } },
      include: { images: true },
    })
    if (exist?.status === 'GRADED') throw errByCode('ASG_ALREADY_GRADED', '作业已批改，不能重新提交')
    if (exist && !a.allowResubmit) throw errByCode('COMMON_CONFLICT', '提交后不可修改，如需重交请联系老师开放', { reason: 'RESUBMIT_DISABLED' })

    const deadlineAt = c.effectiveDeadline(a.deadline, a.deadlineTime)
    const late = deadlineAt.getTime() < Date.now()
    const submittedAt = new Date()

    const created = await prisma.$transaction(async (tx) => {
      if (exist) {
        for (const img of exist.images) fs.rm(img.storageKey, { force: true }, () => {})
        await tx.submissionImage.deleteMany({ where: { submissionId: exist.id } })
        return tx.assignmentSubmission.update({
          where: { id: exist.id },
          data: {
            text: text || null,
            status: 'SUBMITTED',
            isLate: late,
            submittedAt,
            resubmitCount: { increment: 1 },
          },
        })
      }
      const sub = await tx.assignmentSubmission.create({
        data: { assignmentId: a.id, studentId: req.user.id, text: text || null, status: 'SUBMITTED', isLate: late, submittedAt },
      })
      return sub
    })

    let order = 0
    for (const file of files) {
      order += 1
      await prisma.submissionImage.create({
        data: {
          submissionId: created.id,
          kind: 'SUBMISSION',
          orderNo: order,
          storageKey: file.path,
          fileName: file.originalname || path.basename(file.path),
          sizeBytes: file.size,
        },
      })
      file._persisted = true
    }

    const full = await prisma.assignmentSubmission.findUnique({
      where: { id: created.id },
      include: { student: { select: { name: true } }, images: { orderBy: { orderNo: 'asc' } } },
    })
    const respBody = {
      ...c.submissionOut(full, { withItems: false }),
      assignment: { id: a.id, title: a.title, deadline: c.dateOnly(a.deadline) },
    }
    idempotency.save(req.user.id, idemKey, 201, respBody)
    await audit({ userId: req.user.id, action: 'SUBMISSION_CREATE', targetType: 'assignment', targetId: a.id, message: `${late ? '迟交' : '提交'}作业「${a.title}」`, req })
    ok(res, respBody, 201)
  } catch (e) {
    dropUploads(req)
    next(e)
  }
}, multerErrorHandler)

/** 失败/回放路径回收 multer 落盘文件（已入库的图片带 _persisted 标记，不动） */
function dropUploads(req) {
  for (const file of req.files || []) {
    if (!file._persisted) fs.rmSync(file.path, { force: true })
  }
}

// E100 GET /api/assignments/{id}/submissions/{studentId}/images/{imageId}/raw
router.get(
  '/:id/submissions/:studentId/images/:imageId/raw',
  withAuth,
  anyOf(withClassMember({ from: 'assignmentId' }), withParentOf({ from: 'studentIdParam' })),
  async (req, res, next) => {
    try {
        const sub = await prisma.assignmentSubmission.findUnique({
          where: { assignmentId_studentId: { assignmentId: req.params.id, studentId: req.params.studentId } },
          select: { id: true },
        })
        const img = sub
          ? await prisma.submissionImage.findFirst({ where: { id: req.params.imageId, submissionId: sub.id } })
          : null
        if (!img || !fs.existsSync(img.storageKey)) throw errors.notFound('图片不存在')
      res.setHeader('Cache-Control', 'private, max-age=86400')
      res.sendFile(path.resolve(img.storageKey))
    } catch (e) {
      next(e)
    }
  },
)

// E101 POST /api/assignments/{id}/submissions/{studentId}/grade
router.post('/:id/submissions/:studentId/grade', withAuth, withClassTeacher({ from: 'assignmentId' }), async (req, res, next) => {
  try {
    assertWritableClass(req)
    const a = await loadAssignment(req.params.id)
    const body = req.body || {}
    const score = Number(body.score)
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      throw errors.validation('score 需为 0–100 的整数', { field: 'score', min: 0, max: 100 })
    }
    const questionIds = (await prisma.assignmentQuestion.findMany({ where: { assignmentId: a.id }, select: { id: true } })).map((q) => q.id)
    const items = Array.isArray(body.items) ? body.items : []
    items.forEach((it) => {
      if (!questionIds.includes(it.questionId)) {
        throw errors.validation('items.questionId 不属于本作业', { field: 'items', questionId: it.questionId })
      }
      if (!c.VERDICTS.includes(it.verdict)) {
        throw errors.validation('items.verdict 取值不在枚举内', { field: 'items', allowed: c.VERDICTS })
      }
    })
    const sub = await prisma.assignmentSubmission.findUnique({
      where: { assignmentId_studentId: { assignmentId: a.id, studentId: req.params.studentId } },
    })
    if (!sub) throw errByCode('COMMON_NOT_FOUND', '该学生尚未提交')

    const gradedAt = new Date()
    const updated = await prisma.assignmentSubmission.update({
      where: { id: sub.id },
      data: {
        status: 'GRADED',
        score,
        teacherComment: body.comment == null ? null : String(body.comment),
        gradingItems: items.length ? JSON.stringify(items.map((it) => ({
          questionId: it.questionId,
          verdict: it.verdict,
          comment: it.comment == null ? null : String(it.comment),
        }))) : null,
        gradedAt,
      },
      include: { student: { select: { name: true } }, images: { orderBy: { orderNo: 'asc' } } },
    })
    await audit({ userId: req.user.id, action: 'SUBMISSION_GRADE', targetType: 'assignment', targetId: a.id, message: `批改作业「${a.title}」得分 ${score}`, req })
    ok(res, c.submissionOut(updated))
  } catch (e) {
    next(e)
  }
})

// E102 GET /api/assignments/{id}/my-result
router.get('/:id/my-result', withAuth, withClassMember({ from: 'assignmentId' }), async (req, res, next) => {
  try {
    const a = await loadAssignment(req.params.id)
    const sub = await prisma.assignmentSubmission.findUnique({
      where: { assignmentId_studentId: { assignmentId: a.id, studentId: req.user.id } },
      include: { student: { select: { name: true } }, images: { orderBy: { orderNo: 'asc' } } },
    })
    const submission = sub ? c.submissionOut(sub) : null
    if (submission?.items?.length) {
      // 批改时只存 questionId/verdict/comment；结果页要题号与题干，回查本作业题目补齐
      const questions = await prisma.assignmentQuestion.findMany({
        where: { assignmentId: a.id },
        select: { id: true, text: true, orderNo: true },
      })
      const byId = new Map(questions.map((q) => [q.id, q]))
      submission.items = submission.items.map((it) => {
        const q = byId.get(it.questionId)
        return { ...it, text: q?.text ?? '', orderNo: q?.orderNo ?? null }
      })
    }
    ok(res, {
      assignment: {
        id: a.id,
        title: a.title,
        subject: a.subject ?? null,
        deadline: c.dateOnly(a.deadline),
        deadlineTime: a.deadlineTime,
      },
      submission,
    })
  } catch (e) {
    next(e)
  }
})

// E103 GET /api/assignments/{id}/stats
router.get('/:id/stats', withAuth, withClassTeacher({ from: 'assignmentId' }), async (req, res, next) => {
  try {
    const a = await loadAssignment(req.params.id)
    ok(res, await c.assignmentStats(a, { detail: true }))
  } catch (e) {
    next(e)
  }
})

// E104 POST /api/assignments/{id}/to-entry（错题回收，按 imageId 幂等去重）
router.post('/:id/to-entry', withAuth, withClassMember({ from: 'assignmentId' }), async (req, res, next) => {
  try {
    const a = await loadAssignment(req.params.id)
    const body = req.body || {}
    if (!body.notebookId) throw errors.validation('notebookId 必填', { field: 'notebookId' })
    const notebook = await prisma.notebook.findFirst({ where: { id: body.notebookId, userId: req.user.id } })
    if (!notebook) throw errByCode('COMMON_NOT_FOUND', '错题本不存在')
    const items = Array.isArray(body.items) ? body.items : []
    if (!items.length) throw errors.validation('items 不能为空', { field: 'items' })

    const created = []
    const skipped = []
    for (const item of items) {
      const text = item.text ? String(item.text).trim() : ''
      const imageId = item.imageId ? String(item.imageId) : null
      if (!text && !imageId) {
        skipped.push({ reason: 'EMPTY', imageId })
        continue
      }
      if (imageId) {
        const dup = await prisma.wrongEntry.findFirst({
          where: { userId: req.user.id, sourceMeta: { contains: imageId } },
          select: { id: true },
        })
        if (dup) {
          skipped.push({ reason: 'DUPLICATE_IMAGE', imageId })
          continue
        }
      }
      const tagIds = await assertTagIds(prisma, req.user.id, item.tagIds ?? item.tags)
      const row = await prisma.$transaction(async (tx) => {
        let entryImageId = null
        if (imageId) {
          const img = await tx.submissionImage.findFirst({ where: { id: imageId, submission: { studentId: req.user.id } } })
          if (!img) {
            skipped.push({ reason: 'IMAGE_NOT_FOUND', imageId })
            return null
          }
          const copy = await tx.entryImage.create({
            data: { userId: req.user.id, kind: 'SUBMISSION', imagePath: img.storageKey, sha256: crypto.createHash('sha256').update(img.storageKey).digest('hex') },
          })
          entryImageId = copy.id
        }
        const entry = await tx.wrongEntry.create({
          data: {
            userId: req.user.id,
            notebookId: notebook.id,
            stem: text || '（图片题目）',
            subject: c.SUBJECTS.includes(item.subject) ? item.subject : a.subject,
            errorStatus: 'UNKNOWN',
            mastery: 'NEW',
            source: 'EXTERNAL',
            sourceMeta: JSON.stringify({ assignmentId: a.id, imageId: imageId ?? null }),
            nextReviewAt: addDays(new Date(), 1),
          },
        })
        if (entryImageId) await tx.entryImage.update({ where: { id: entryImageId }, data: { entryId: entry.id } })
        await setEntryTags(tx, req.user.id, entry.id, tagIds)
        await tx.notebook.update({ where: { id: notebook.id }, data: { entryCount: { increment: 1 } } })
        return { entry, entryImageId }
      })
      if (row) created.push({ entryId: row.entry.id, sourceImageId: imageId ?? row.entryImageId })
    }
    await audit({ userId: req.user.id, action: 'ASSIGNMENT_TO_ENTRY', targetType: 'assignment', targetId: a.id, message: `回收 ${created.length} 道作业错题`, req })
    ok(res, { created, skipped }, 201)
  } catch (e) {
    next(e)
  }
})

// ————————————————————————————————— multer 错误归一

function multerErrorHandler(err, req, res, next) {
  if (err && err.code === 'LIMIT_UNEXPECTED_FILE') {
    return next(errByCode('SUB_INVALID_IMAGE', `最多提交 ${MAX_IMAGES} 张图片`, { max: MAX_IMAGES }))
  }
  if (err && err.code === 'ENOSPC') return next(errByCode('COMMON_STORAGE_FULL', '服务器存储空间不足'))
  return next(err)
}

module.exports = router
module.exports.meRouter = meRouter
