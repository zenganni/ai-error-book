// AI 错题本后端服务（ENG-002 V2.2 · Express + Prisma · 双库 SQLite/PostgreSQL）
// 路由按 §3.2–§3.12 分组挂载；§6 冻结模块中 classes / assignments / parent 已随 V2.2 解冻，
// 仅 school（ schools 表 / SCHOOL_ADMIN / OOS_CROSS_SCHOOL）仍留二期。
const express = require('express')
const cors = require('cors')
const config = require('./config')
const { withAuth } = require('./middleware/auth')
const { errorHandler, notFound } = require('./middleware/error')

const app = express()

// 安全响应头（需求行4：CSP/HSTS/X-Frame-Options）。纯 API 服务，CSP 取收紧策略，
// 不影响 JSON 接口与跨源 <img> 加载；HSTS 仅在生产 HTTPS 下发送，避免干扰本地 HTTP 调试。
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'")
  if (config.IS_PROD) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  next()
})

// 中间件
app.use(cors({ origin: true, credentials: true }))
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))

// 上传图片不再有公开静态目录：读取一律走鉴权路由（E24 错题原图 / E100 作答图 / E09 GET /api/uploads/{file}），
// 未登录拼 URL 不再能拿到他人原图（TC-507 / LQR-10）。

// —— 公开元信息（E11/E12）——
app.use('/api', require('./routes/meta'))

// —— 认证与账号（E01–E10；auth 内部自控公开路由）——
app.use('/api/auth', require('./routes/auth'))
app.use('/api/users', withAuth, require('./routes/users'))
app.use('/api/uploads', withAuth, require('./routes/uploads'))
app.use('/api/dashboard', withAuth, require('./routes/dashboard'))

// —— 错题本与错题（E13–E25）——
app.use('/api/notebooks', withAuth, require('./routes/notebooks'))
app.use('/api/entries', withAuth, require('./routes/entries'))
app.use('/api/analyze', withAuth, require('./routes/analyze'))

// —— 标签（E26–E30）——
app.use('/api/tags', withAuth, require('./routes/tags'))

// —— 练习 / 复习 / 统计（E32–E44）——
app.use('/api/practice', withAuth, require('./routes/practice'))
app.use('/api/reviews', withAuth, require('./routes/reviews'))
app.use('/api/stats', withAuth, require('./routes/stats'))

// —— 整卷 / OCR（E45–E57）——
app.use('/api/sheet-sessions', withAuth, require('./routes/sheets'))

// —— 打印 / 数据（E58–E64）——
app.use('/api/print', withAuth, require('./routes/printing'))
app.use('/api/exports', withAuth, require('./routes/data'))
app.use('/api/imports', withAuth, require('./routes/data'))

// —— 系统管理（E65–E80 + E31，内部含 withAdmin）——
app.use('/api/admin', withAuth, require('./routes/admin'))

// —— 协同域（E81–E114）：鉴权级别按契约逐路由声明，故挂载点不再统一压 withAuth ——
app.use('/api/classes', require('./routes/classes'))
app.use('/api/assignments', require('./routes/assignments'))
app.use('/api/parent', require('./routes/parent'))
// 家长绑定域（R101–R103：/api/parents 复数，基座既有契约，与 V2.2 的 /api/parent 单数并存）
app.use('/api/parents', withAuth, require('./routes/parents'))
app.use('/api/me', require('./routes/assignments').meRouter)
app.use('/api/me', require('./routes/parent').meRouter)

// 错误处理
app.use(notFound)
app.use(errorHandler)

// 直接 `node src/index.js` 时监听端口；被测试 require 时只导出 app（node:test 内起临时端口）
if (require.main === module) {
  // 定时任务：学习提醒（二期）
  if (process.env.NODE_ENV !== 'test') {
    try { require('./jobs/reminderJob').start() } catch (e) { console.warn('[cron] 启动失败:', e.message) }
  }
  app.listen(config.PORT, () => {
    console.log('\n========================================')
    console.log('  AI 错题本后端服务已启动（ENG-002 V2.2）')
    console.log(`  地址: http://localhost:${config.PORT}`)
    console.log(`  健康检查: http://localhost:${config.PORT}/api/health`)
    console.log('========================================\n')
  })
}

module.exports = app
