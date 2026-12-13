// 元信息（ENG-002 E11/E12）
const express = require('express')
const config = require('../config')
const prisma = require('../prisma')
const { ok } = require('../utils/response')

const router = express.Router()

function dbKind() {
  return String(config.DATABASE_URL || '').startsWith('file:') ? 'sqlite' : 'pg'
}

// E11 GET /api/health（公开）
router.get('/health', async (req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    ok(res, { status: 'ok', db: dbKind(), version: config.VERSION, time: new Date().toISOString() })
  } catch (e) {
    next(e)
  }
})

// E12 GET /api/version（公开）
router.get('/version', (req, res) => {
  ok(res, { version: config.VERSION, buildAt: config.BUILD_AT })
})

module.exports = router
