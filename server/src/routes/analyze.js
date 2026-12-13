// 单题 AI 分析（ENG-002 E25）：哈希缓存 / force 强刷 / 缓存清理
const express = require('express')
const prisma = require('../prisma')
const ai = require('../services/ai')
const { ok, errors } = require('../utils/response')

const router = express.Router()

router.post('/', async (req, res, next) => {
  try {
    const { imageId, force = false, feature = 'GENERAL' } = req.body || {}
    if (!imageId) throw errors.validation('缺少 imageId', { field: 'imageId' })
    const image = await prisma.entryImage.findFirst({ where: { id: imageId, userId: req.user.id } })
    if (!image) throw errors.notFound('图片不存在')
    const result = await ai.analyze({ userId: req.user.id, image, feature, force: !!force })
    ok(res, result)
  } catch (e) {
    next(e)
  }
})

// 清理 AI 结果缓存（管理员维护）
router.delete('/cache', async (req, res, next) => {
  try {
    if (req.user.role !== 'ADMIN') throw errors.forbidden('仅管理员可清理缓存')
    const cleared = ai.clearCache()
    ok(res, { cleared })
  } catch (e) {
    next(e)
  }
})

module.exports = router
