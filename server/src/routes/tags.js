// 标签路由（ENG-002 §3.4：E26–E30；E31 管理员迁移在 admin.js）
const express = require('express')
const prisma = require('../prisma')
const { ok, errors, ApiError } = require('../utils/response')

const router = express.Router()

// 可见范围：系统标签（userId=null）+ 自有自定义标签
const visible = (userId) => ({ OR: [{ userId }, { userId: null }] })

function tryPinyin() {
  try {
    return require('pinyin-pro').pinyin
  } catch {
    return null // 安装失败时拼音补全回退为空串
  }
}

// E26 GET /api/tags —— 标签树（含计数）
router.get('/', async (req, res, next) => {
  try {
    const rows = await prisma.tag.findMany({
      where: visible(req.user.id),
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    })
    const nodes = new Map(
      rows.map((r) => [r.id, { id: r.id, parentId: r.parentId, name: r.name, scope: r.scope, subject: r.subject, entryCount: r.entryCount, children: [] }])
    )
    const roots = []
    for (const node of nodes.values()) {
      if (node.parentId && nodes.has(node.parentId)) nodes.get(node.parentId).children.push(node)
      else roots.push(node)
    }
    const scope = req.query.scope ? String(req.query.scope) : null
    const subject = req.query.subject ? String(req.query.subject) : null
    let total = 0
    const keep = (node) => {
      node.children = node.children.filter(keep)
      total += 1
      const selfMatch = (!scope || node.scope === scope) && (!subject || node.subject === subject || node.subject === null)
      return selfMatch || node.children.length > 0
    }
    const items = roots.filter(keep)
    ok(res, { items, total })
  } catch (e) {
    next(e)
  }
})

// E27 POST /api/tags —— 新建自定义标签
router.post('/', async (req, res, next) => {
  try {
    const { name, parentId, subject } = req.body || {}
    if (!name || !String(name).trim()) throw errors.validation('name 不能为空', { field: 'name' })
    const trimmed = String(name).trim()

    let parentSubject = null
    if (parentId) {
      const parent = await prisma.tag.findFirst({ where: { id: parentId, ...visible(req.user.id) } })
      if (!parent) throw errors.notFound('父标签不存在')
      parentSubject = parent.subject
    }
    // 同父下重名（SQLite 唯一索引对 NULL 不去重，需手动校验）
    const dup = await prisma.tag.findFirst({ where: { name: trimmed, parentId: parentId || null, ...visible(req.user.id) } })
    if (dup) throw new ApiError('COMMON_CONFLICT', 409, '同级下已存在同名标签')

    const tag = await prisma.tag.create({
      data: {
        userId: req.user.id,
        parentId: parentId || null,
        name: trimmed,
        scope: 'CUSTOM',
        subject: subject || parentSubject || null,
      },
    })
    ok(res, tag, 201)
  } catch (e) {
    next(e)
  }
})

// E28 PATCH /api/tags/{id} —— 改名/移动
router.patch('/:id', async (req, res, next) => {
  try {
    const tag = await prisma.tag.findFirst({ where: { id: req.params.id, ...visible(req.user.id) } })
    if (!tag) throw errors.notFound('标签不存在')
    if (tag.scope === 'SYSTEM') throw new ApiError('TAG_SYSTEM_PROTECTED', 409, '系统标签禁止修改')

    const { name, parentId } = req.body || {}
    let newParentId = tag.parentId
    if (parentId !== undefined) {
      if (parentId !== null) {
        const parent = await prisma.tag.findFirst({ where: { id: parentId, ...visible(req.user.id) } })
        if (!parent) throw errors.notFound('目标父标签不存在')
        // 成环检测：沿父链不能回到自身
        let cursor = parent
        while (cursor) {
          if (cursor.id === tag.id) throw new ApiError('TAG_CYCLE', 422, '标签移动会形成环')
          cursor = cursor.parentId ? await prisma.tag.findUnique({ where: { id: cursor.parentId } }) : null
        }
      }
      newParentId = parentId
    }
    const trimmed = name !== undefined ? String(name).trim() : tag.name
    if (!trimmed) throw errors.validation('name 不能为空', { field: 'name' })
    const dup = await prisma.tag.findFirst({
      where: { name: trimmed, parentId: newParentId, id: { not: tag.id }, ...visible(req.user.id) },
    })
    if (dup) throw new ApiError('COMMON_CONFLICT', 409, '同级下已存在同名标签')

    const updated = await prisma.tag.update({ where: { id: tag.id }, data: { name: trimmed, parentId: newParentId } })
    ok(res, updated)
  } catch (e) {
    next(e)
  }
})

// E29 DELETE /api/tags/{id} —— 删除（子节点 parent_id 上提）
router.delete('/:id', async (req, res, next) => {
  try {
    const tag = await prisma.tag.findFirst({ where: { id: req.params.id, ...visible(req.user.id) } })
    if (!tag) throw errors.notFound('标签不存在')
    if (tag.scope === 'SYSTEM') throw new ApiError('TAG_SYSTEM_PROTECTED', 409, '系统标签禁止删除')
    await prisma.$transaction(async (tx) => {
      await tx.tag.updateMany({ where: { parentId: tag.id }, data: { parentId: tag.parentId } })
      // entry_tags 由 onDelete: Cascade 级联清除
      await tx.tag.delete({ where: { id: tag.id } })
    })
    ok(res, null, 204)
  } catch (e) {
    next(e)
  }
})

// E30 GET /api/tags/complete —— 中文 + 拼音前缀补全
router.get('/complete', async (req, res, next) => {
  try {
    const q = req.query.q
    if (!q || !String(q).trim()) throw errors.validation('缺少 q 参数', { field: 'q' })
    const kw = String(q).trim()
    const pinyin = tryPinyin()

    const toPinyin = (name) => {
      if (!pinyin) return ''
      try { return pinyin(name, { toneType: 'none', type: 'array' }).join('') } catch { return '' }
    }

    const rows = await prisma.tag.findMany({
      where: { name: { contains: kw }, ...visible(req.user.id) },
      take: 20,
      orderBy: { createdAt: 'asc' },
    })
    const seen = new Set(rows.map((r) => r.id))
    const items = rows.map((r) => ({ id: r.id, name: r.name, pinyin: toPinyin(r.name) }))

    // 纯 ASCII 关键字且中文命中不足时，追加拼音前缀匹配
    if (items.length < 20 && /^[a-zA-Z]+$/.test(kw) && pinyin) {
      const all = await prisma.tag.findMany({ where: visible(req.user.id), orderBy: { createdAt: 'asc' } })
      for (const r of all) {
        if (items.length >= 20) break
        if (seen.has(r.id)) continue
        const py = toPinyin(r.name)
        if (py && py.toLowerCase().startsWith(kw.toLowerCase())) {
          items.push({ id: r.id, name: r.name, pinyin: py })
        }
      }
    }
    ok(res, { items })
  } catch (e) {
    next(e)
  }
})

module.exports = router
