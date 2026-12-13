// E02 登录限流（附录 A 行 14）：独立进程 + 独立端口，阈值压到 3 次以确定性触发 429。
// 限流计数是进程内 Map，因此本文件必须与 auth-flow.test.js 分进程跑（node --test 默认每文件一进程）。
process.env.NODE_ENV = 'test'
process.env.LOGIN_MAX_ATTEMPTS = '3'
process.env.LOGIN_WINDOW_MS = String(15 * 60 * 1000)

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const prisma = require('../src/prisma')
const config = require('../src/config')
const app = require('../src/index')

let server
let base
let userId = null
const mail = 'm10-ratelimit@example.com'
const pwd = 'secret123'

async function attempt(password) {
  const res = await fetch(`${base}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mail, password }),
  })
  const text = await res.text()
  let body = null
  try { body = JSON.parse(text) } catch { /* 非 JSON 时按原文断言 */ }
  return { status: res.status, body, headers: res.headers, text }
}

before(async () => {
  assert.equal(config.LOGIN_MAX_ATTEMPTS, 3, '限流阈值应读环境变量，否则本文件测的是缺省值')
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  base = `http://127.0.0.1:${server.address().port}`
  await prisma.user.deleteMany({ where: { email: mail } })
  const created = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mail, password: pwd, confirmPassword: pwd, name: '限流探针' }),
  })
  assert.equal(created.status, 201, await created.text())
  const row = await prisma.user.findUnique({ where: { email: mail } })
  userId = row.id
})

after(async () => {
  if (userId) {
    await prisma.auditLog.deleteMany({ where: { userId } })
    await prisma.user.delete({ where: { id: userId } })
  }
  await server.close()
  await prisma.$disconnect()
})

test('连续失败到达阈值后 429，且必带 Retry-After 与可读文案', async () => {
  for (let i = 0; i < 3; i++) {
    const r = await attempt('wrong-password')
    assert.equal(r.status, 401, `第 ${i + 1} 次应仍走密码校验：${r.text}`)
  }
  const limited = await attempt('wrong-password')
  assert.equal(limited.status, 429, limited.text)
  assert.equal(limited.body.code, 'COMMON_RATE_LIMITED')
  assert.equal(typeof limited.body.message, 'string')
  assert.ok(limited.body.message.length > 0, '429 必须有前端可直接转述的 message')

  const retryAfter = Number(limited.headers.get('Retry-After'))
  assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1, `Retry-After 应为正整数秒，实得 ${limited.headers.get('Retry-After')}`)
  assert.ok(retryAfter <= 15 * 60, 'Retry-After 不应超过窗口长度')

  //  正确密码在窗口内同样被挡：限流保护的是端点，不是"猜对就放行"
  const blockedEvenIfRight = await attempt(pwd)
  assert.equal(blockedEvenIfRight.status, 429, blockedEvenIfRight.text)
})

test('非 E02 端点不受登录限流影响', async () => {
  const res = await fetch(`${base}/api/auth/session`)
  assert.equal(res.status, 200, await res.text())
})
