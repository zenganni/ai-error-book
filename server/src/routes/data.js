// 导入 / 导出（ENG-002 §3.7：E59–E64）。导出同步执行，产物落 server/data/tasks/。
// 说明：EXPORT_PDF 为伪产物（.md 文本占位），真实 PDF 渲染为二期。
const express = require('express')
const fs = require('fs')
const path = require('path')
const config = require('../config')
const prisma = require('../prisma')
const { ok, errors, parsePagination, listEnvelope, ApiError } = require('../utils/response')

const router = express.Router()

const EXPORT_TYPES = ['EXPORT_JSON', 'EXPORT_MD', 'EXPORT_PDF', 'EXPORT_PRACTICE']
const DATA_VERSION = '2.1'
const TASKS_DIR = path.join(config.DATA_DIR, 'tasks')
fs.mkdirSync(TASKS_DIR, { recursive: true })

function timestamp() {
  const p = (n) => String(n).padStart(2, '0')
  const d = new Date()
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// —— 导出数据组装 ——
async function collectExportData(userId, type) {
  const notebooks = await prisma.notebook.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })
  const entries = await prisma.wrongEntry.findMany({
    where: { userId },
    include: { tags: { include: { tag: true } } },
    orderBy: { createdAt: 'asc' },
  })
  const entryPayload = entries.map((e) => ({
    notebook: notebooks.find((n) => n.id === e.notebookId)?.name || '默认错题本',
    stem: e.stem,
    answer: e.answer,
    analysis: e.analysis,
    note: e.note,
    subject: e.subject,
    gradeTerm: e.gradeTerm,
    errorStatus: e.errorStatus,
    mastery: e.mastery,
    source: e.source,
    tags: e.tags.map((t) => t.tag.name),
    createdAt: e.createdAt,
  }))
  const nbPayload = [...new Set(entryPayload.map((e) => e.notebook))].map((name) => ({
    name,
    description: notebooks.find((n) => n.name === name)?.description || null,
  }))
  const tagNames = [...new Set(entries.flatMap((e) => e.tags))]

  if (type === 'EXPORT_PRACTICE') {
    const practices = await prisma.practiceRecord.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })
    return { version: DATA_VERSION, exportedAt: new Date().toISOString(), practice: practices }
  }
  return { version: DATA_VERSION, exportedAt: new Date().toISOString(), notebooks: nbPayload, entries: entryPayload, tags: tagNames }
}

function renderMarkdown(data) {
  const lines = [`# 错题导出（${data.exportedAt}）`, '']
  for (const e of data.entries || []) {
    lines.push(`## ${e.stem.split('\n')[0] || '（无题干）'}`)
    lines.push(`- 错题本：${e.notebook}｜学科：${e.subject || '未分类'}｜掌握度：${e.mastery}`)
    if (e.answer) lines.push(`**答案**：${e.answer}`)
    if (e.analysis) lines.push(`**解析**：${e.analysis}`)
    if (e.tags && e.tags.length) lines.push(`**标签**：${e.tags.join('、')}`)
    lines.push('')
  }
  return lines.join('\n')
}

// 导出任务执行体：组装数据 → 落盘 → 置 DONE；失败置 FAILED 后上抛（同步路径转 500）
async function runExport(task, type) {
  try {
    const data = await collectExportData(task.userId, type)
    const ext = type === 'EXPORT_JSON' || type === 'EXPORT_PRACTICE' ? 'json' : 'md'
    const name = `${type === 'EXPORT_PRACTICE' ? '练习记录' : '错题导出'}-${timestamp()}.${ext}`
    const filePath = path.join(TASKS_DIR, `${task.id}.${ext}`)
    const content = ext === 'json' ? JSON.stringify(data, null, 2) : renderMarkdown(data)
    fs.writeFileSync(filePath, content, 'utf8')
    const size = fs.statSync(filePath).size
    await prisma.dataTask.update({
      where: { id: task.id },
      data: {
        status: 'DONE',
        progress: 100,
        artifactPath: filePath,
        artifactName: name,
        sizeBytes: size,
        completedAt: new Date(),
      },
    })
  } catch (e) {
    await prisma.dataTask.update({
      where: { id: task.id },
      data: { status: 'FAILED', errorCode: 'COMMON_UPSTREAM', completedAt: new Date() },
    })
    throw e
  }
}

// E59 POST /api/exports —— 创建导出任务（同步执行）
router.post('/', async (req, res, next) => {
  try {
    const { type, scope } = req.body || {}
    if (!type || !EXPORT_TYPES.includes(type)) {
      throw errors.validation('type 取值不合法', { field: 'type', allowed: EXPORT_TYPES })
    }
    const task = await prisma.dataTask.create({
      data: { userId: req.user.id, type, status: 'RUNNING', progress: 10 },
    })

    // E62 回归钩子（接口测试报告：「任务未完成即下载 409」分支因导出瞬时完成无法触发）：
    // 设置 EXPORT_SLOW_MS 后创建请求先行返回 RUNNING，任务延迟 ms 毫秒（上限 60s）再异步推进，
    // 测试侧即可在窗口期内轮询/下载命中 409。未设置时保持原同步语义（响应即含结果状态）。
    const slowMs = Math.min(Number(process.env.EXPORT_SLOW_MS) || 0, 60000)
    if (slowMs > 0) {
      setTimeout(() => {
        runExport(task, type).catch((e) => console.error('[export] 异步任务失败:', e.message))
      }, slowMs)
      return ok(res, { taskId: task.id, status: 'RUNNING' }, 201)
    }

    try {
      await runExport(task, type)
    } catch (e) {
      return next(e)
    }
    ok(res, { taskId: task.id, status: 'PENDING' }, 201)
  } catch (e) {
    next(e)
  }
})

// E60 GET /api/exports —— 导出任务列表
router.get('/', async (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePagination(req)
    const where = { userId: req.user.id, type: { in: EXPORT_TYPES } }
    const [rows, total] = await Promise.all([
      prisma.dataTask.findMany({ where, orderBy: { createdAt: 'desc' }, skip: offset, take: pageSize }),
      prisma.dataTask.count({ where }),
    ])
    ok(res, listEnvelope(rows, total, page, pageSize))
  } catch (e) {
    next(e)
  }
})

// E61 GET /api/exports/{id} —— 任务状态与预检信息
router.get('/:id', async (req, res, next) => {
  try {
    const task = await prisma.dataTask.findFirst({ where: { id: req.params.id, userId: req.user.id } })
    if (!task) throw errors.notFound('任务不存在')
    let precheck = null
    if (task.precheckMeta) {
      try { precheck = JSON.parse(task.precheckMeta) } catch { precheck = null }
    }
    ok(res, {
      id: task.id,
      type: task.type,
      status: task.status,
      progress: task.progress,
      artifactName: task.artifactName,
      precheck,
      createdAt: task.createdAt,
      completedAt: task.completedAt,
    })
  } catch (e) {
    next(e)
  }
})

// E62 GET /api/exports/{id}/download —— 下载产物
router.get('/:id/download', async (req, res, next) => {
  try {
    const task = await prisma.dataTask.findFirst({ where: { id: req.params.id, userId: req.user.id } })
    if (!task) throw errors.notFound('任务不存在')
    if (task.status !== 'DONE' || !task.artifactPath || !fs.existsSync(task.artifactPath)) {
      throw new ApiError('COMMON_CONFLICT', 409, '任务尚未完成或产物缺失')
    }
    res.download(task.artifactPath, task.artifactName || path.basename(task.artifactPath))
  } catch (e) {
    next(e)
  }
})

// E63 POST /api/imports/precheck —— 版本兼容 + 冲突预检
// importFileId：经 /api/uploads 上传的 JSON 文件 imageId（读取上传文件解析）
// （本路由同时挂载在 /api/exports 与 /api/imports 下）
router.post('/precheck', async (req, res, next) => {
  try {
    const { importFileId } = req.body || {}
    if (!importFileId) throw errors.validation('缺少 importFileId', { field: 'importFileId' })
    const file = await prisma.entryImage.findFirst({ where: { id: importFileId, userId: req.user.id } })
    if (!file || !fs.existsSync(file.imagePath)) throw errors.notFound('导入文件不存在，请先通过 /api/uploads 上传')

    let payload
    try {
      payload = JSON.parse(fs.readFileSync(file.imagePath, 'utf8'))
    } catch {
      throw errors.validation('文件不是合法的 JSON 备份')
    }
    const version = String(payload.version || '')
    const compatible = version.startsWith('2.')
    if (!compatible) throw new ApiError('DATA_VERSION_UNSUPPORTED', 422, `备份版本 ${version || '未知'} 不受支持`)

    const nbNames = [...new Set((payload.entries || []).map((e) => e.notebook).filter(Boolean).concat((payload.notebooks || []).map((n) => n.name).filter(Boolean)))]
    const existing = await prisma.notebook.findMany({ where: { userId: req.user.id, name: { in: nbNames } } })
    const conflicts = existing.map((n) => ({ kind: 'NOTEBOOK', name: n.name }))
    const counts = {
      notebooks: nbNames.length,
      entries: (payload.entries || []).length,
      tags: (payload.tags || []).length,
    }

    const task = await prisma.dataTask.create({
      data: {
        userId: req.user.id,
        type: 'IMPORT',
        status: 'DONE',
        progress: 100,
        artifactPath: file.imagePath,
        artifactName: path.basename(file.imagePath),
        precheckMeta: JSON.stringify({ version, compatible, conflicts, counts, payload }),
        completedAt: new Date(),
      },
    })

    ok(res, { version, compatible, conflicts, counts, importToken: task.id })
  } catch (e) {
    next(e)
  }
})

// E64 POST /api/imports/confirm —— 预检后导入（CREATE_ALL / SKIP）
router.post('/confirm', async (req, res, next) => {
  try {
    const { importToken, mode } = req.body || {}
    if (!importToken) throw errors.validation('缺少 importToken', { field: 'importToken' })
    if (!mode || !['CREATE_ALL', 'SKIP'].includes(mode)) {
      throw errors.validation('mode 取值不合法', { field: 'mode', allowed: ['CREATE_ALL', 'SKIP'] })
    }
    const task = await prisma.dataTask.findFirst({ where: { id: importToken, userId: req.user.id, type: 'IMPORT' } })
    if (!task || !task.precheckMeta) throw errors.notFound('预检任务不存在，请先执行 precheck')

    let meta
    try { meta = JSON.parse(task.precheckMeta) } catch { throw errors.validation('预检数据损坏，请重新预检') }

    const payload = meta.payload || {}
    const imported = { notebooks: 0, entries: 0, tags: 0 }
    let skipped = 0

    // 重名本：CREATE_ALL 一律新建（自动加后缀），SKIP 跳过冲突项
    const existingNames = new Set((await prisma.notebook.findMany({ where: { userId: req.user.id } })).map((n) => n.name))
    const nbCache = new Map()

    async function ensureNotebook(name) {
      if (nbCache.has(name)) return nbCache.get(name)
      let target = existingNames.has(name) ? await prisma.notebook.findFirst({ where: { userId: req.user.id, name } }) : null
      if (target && mode === 'CREATE_ALL') {
        // CREATE_ALL：新建带后缀的本
        let suffix = 2
        let newName = `${name} (导入${suffix})`
        while (existingNames.has(newName)) newName = `${name} (导入${++suffix})`
        target = await prisma.notebook.create({ data: { userId: req.user.id, name: newName } })
        existingNames.add(newName)
        imported.notebooks += 1
      } else if (!target) {
        target = await prisma.notebook.create({ data: { userId: req.user.id, name } })
        existingNames.add(name)
        imported.notebooks += 1
      }
      nbCache.set(name, target)
      return target
    }

    // 标签 find-or-create（custom，一级）
    const tagCache = new Map()
    async function ensureTag(name) {
      if (tagCache.has(name)) return tagCache.get(name)
      let tag = await prisma.tag.findFirst({ where: { userId: req.user.id, name } })
      if (!tag) {
        tag = await prisma.tag.create({ data: { userId: req.user.id, name, scope: 'CUSTOM' } })
        imported.tags += 1
      }
      tagCache.set(name, tag)
      return tag
    }
    for (const name of payload.tags || []) await ensureTag(String(name))

    for (const e of payload.entries || []) {
      const nbName = e.notebook || '默认错题本'
      if (mode === 'SKIP') {
        const dup = await prisma.wrongEntry.findFirst({
          where: { userId: req.user.id, stem: e.stem, notebook: { name: nbName } },
        })
        if (dup) {
          skipped += 1
          continue
        }
      }
      const nb = await ensureNotebook(nbName)
      const entry = await prisma.wrongEntry.create({
        data: {
          userId: req.user.id,
          notebookId: nb.id,
          stem: e.stem || '（空题干）',
          answer: e.answer ?? null,
          analysis: e.analysis ?? null,
          note: e.note ?? null,
          subject: e.subject ?? null,
          gradeTerm: e.gradeTerm ?? null,
          errorStatus: e.errorStatus || 'UNKNOWN',
          mastery: e.mastery || 'NEW',
          source: e.source || 'EXTERNAL',
          sourceMeta: JSON.stringify({ importedFrom: task.artifactName, originCreatedAt: e.createdAt || null }),
          nextReviewAt: new Date(Date.now() + 24 * 3600 * 1000),
        },
      })
      imported.entries += 1
      await prisma.notebook.update({ where: { id: nb.id }, data: { entryCount: { increment: 1 } } })
      const tagNames = [...new Set(e.tags || [])].slice(0, 5)
      for (const t of tagNames) {
        const tag = await ensureTag(t)
        await prisma.entryTag.create({ data: { userId: req.user.id, entryId: entry.id, tagId: tag.id } })
        await prisma.tag.update({ where: { id: tag.id }, data: { entryCount: { increment: 1 } } })
      }
    }

    ok(res, { imported, skipped })
  } catch (e) {
    next(e)
  }
})

module.exports = router
