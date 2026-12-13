// Prisma Client 单例（不改 db 包）。
// 复用 db 包（d:/ai-error-book/db）内已生成的 @prisma/client，
// DATABASE_URL 由 server/.env 提供（config.js 必须先加载）。
const path = require('path')
require('./config')

const { PrismaClient } = require(require.resolve('@prisma/client', {
  paths: [path.resolve(__dirname, '..', '..', 'db')],
}))

const prisma = new PrismaClient()

module.exports = prisma
