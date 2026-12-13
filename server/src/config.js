// 后端配置（ENG-002 V2.1）
// 手动解析 server/.env（不引入 dotenv），必须在本文件被 require 时完成，
// 且先于任何 prisma.js 的 require，保证 DATABASE_URL 生效。
const fs = require('fs')
const path = require('path')

const envPath = path.join(__dirname, '..', '.env')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    const v = m[2].replace(/^["']|["']$/g, '')
    if (process.env[m[1]] === undefined) process.env[m[1]] = v
  }
} else {
  console.warn('[config] 未找到 server/.env，DATABASE_URL 将为空导致无法连接数据库。')
  console.warn('[config] 请执行：copy server\\.env.example server\\.env（详见根 README.md）')
}

if (!process.env.JWT_SECRET) throw new Error('Set JWT_SECRET in server/.env')

const pkg = require('../package.json')

module.exports = {
  PORT: Number(process.env.PORT) || 3001,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: '7d',
  COOKIE_NAME: 'aibook_token',
  DATABASE_URL: process.env.DATABASE_URL || '',
  UPLOAD_DIR: process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'),
  MAX_FILE_SIZE: Number(process.env.MAX_FILE_SIZE) || 20 * 1024 * 1024, // §2.2 单文件 ≤20MB
  ALLOWED_MIME: ['image/jpeg', 'image/png', 'image/webp', 'application/json'], // json 供导入备份文件使用
  VERSION: pkg.version,
  BUILD_AT: process.env.BUILD_AT || null,
  DATA_DIR: path.join(__dirname, '..', 'data'),
  // 备份目录配额（E116/E117 用满即 507），默认 200MB
  MAX_BACKUP_BYTES: Number(process.env.MAX_BACKUP_BYTES) || 200 * 1024 * 1024,
  // 运行环境：生产环境启用 Cookie secure 与 HSTS（需求行4 认证安全）
  IS_PROD: process.env.NODE_ENV === 'production',
  // 登录限流（429 必附 Retry-After，§2.3）
  // 缺省 15 分钟 5 次；测试进程用环境变量压缩窗口，避免真实等待。
  LOGIN_WINDOW_MS: Number(process.env.LOGIN_WINDOW_MS) || 15 * 60 * 1000,
  LOGIN_MAX_ATTEMPTS: Number(process.env.LOGIN_MAX_ATTEMPTS) || 5,
}
