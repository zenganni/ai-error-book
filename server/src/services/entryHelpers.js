// 错题-标签/序列化公共逻辑（entries 与 notebooks 共用）
const path = require('path')
const { ApiError, errors } = require('../utils/response')

const MAX_TAGS_PER_ENTRY = 5 // §2.4 TAG_LIMIT_EXCEEDED

function addDays(date, days) {
  const d = new Date(date.getTime())
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

// sourceMeta 落库为 JSON 文本（§4.2），响应时还原为对象
function parseEntry(e) {
  if (!e) return e
  let meta = e.sourceMeta
  if (typeof meta === 'string' && meta) {
    try { meta = JSON.parse(meta) } catch { /* 保持原样 */ }
  }
  return { ...e, sourceMeta: meta ?? null }
}

/**
 * 带关联的错题出参（E19 详情与 E17 列表共用同一形状，缺口 G-02）
 * 入参须为 include: { tags: { include: { tag } }, images } 的行；缺关联时输出空数组。
 */
function entryFullOut(e) {
  if (!e) return e
  const { tags = [], images = [], ...rest } = e
  return {
    ...parseEntry(rest),
    tags: tags.map((t) => ({ id: t.tag.id, name: t.tag.name, scope: t.tag.scope, subject: t.tag.subject })),
    images: images.map((img) => ({
      id: img.id,
      kind: img.kind,
      url: `/api/uploads/${path.basename(img.imagePath)}`,
      sha256: img.sha256,
      sortOrder: img.sortOrder,
      questionFrame: img.questionFrame,
      handwritingFrame: img.handwritingFrame,
    })),
    info: { reviewStage: e.reviewStage, nextReviewAt: e.nextReviewAt, masteredAt: e.masteredAt },
  }
}

// 校验 tagIds：原始数组 ≤5（去重前）、必须存在且属于当前用户或系统标签
async function assertTagIds(prisma, userId, tagIds) {
  if (tagIds === undefined || tagIds === null) return []
  if (!Array.isArray(tagIds)) throw errors.badRequest('tagIds 必须为数组')
  if (tagIds.length > MAX_TAGS_PER_ENTRY) {
    throw new ApiError('TAG_LIMIT_EXCEEDED', 422, `单题标签不能超过 ${MAX_TAGS_PER_ENTRY} 个`)
  }
  const ids = [...new Set(tagIds)]
  if (!ids.length) return []
  const tags = await prisma.tag.findMany({ where: { id: { in: ids }, OR: [{ userId }, { userId: null }] } })
  if (tags.length !== ids.length) throw errors.notFound('部分标签不存在或不可用')
  return ids
}

// 事务内重设错题标签，并同步 tag.entryCount 缓存
async function setEntryTags(tx, userId, entryId, tagIds) {
  const old = await tx.entryTag.findMany({ where: { entryId }, select: { tagId: true } })
  const oldIds = old.map((r) => r.tagId)
  const removed = oldIds.filter((id) => !tagIds.includes(id))
  const added = tagIds.filter((id) => !oldIds.includes(id))
  if (removed.length) {
    await tx.entryTag.deleteMany({ where: { entryId, tagId: { in: removed } } })
    await tx.tag.updateMany({ where: { id: { in: removed } }, data: { entryCount: { decrement: 1 } } })
  }
  if (added.length) {
    await tx.entryTag.createMany({ data: added.map((tagId) => ({ userId, entryId, tagId })) })
    await tx.tag.updateMany({ where: { id: { in: added } }, data: { entryCount: { increment: 1 } } })
  }
}

// 删除错题前递减其标签的 entryCount
async function decrementTagsOnDelete(tx, entryId) {
  const links = await tx.entryTag.findMany({ where: { entryId }, select: { tagId: true } })
  if (links.length) {
    await tx.tag.updateMany({
      where: { id: { in: links.map((l) => l.tagId) } },
      data: { entryCount: { decrement: 1 } },
    })
  }
}

module.exports = { MAX_TAGS_PER_ENTRY, addDays, parseEntry, entryFullOut, assertTagIds, setEntryTags, decrementTagsOnDelete }
