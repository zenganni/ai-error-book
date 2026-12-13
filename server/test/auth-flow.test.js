// 认证链路集成测试（M10 验收：E01–E08 + 428 拦截矩阵 + 429）
// 其余测试文件一律 jwt.sign 现场签发以避开 E02 限流，本文件专测"真实登录"这条路径。
process.env.NODE_ENV = 'test'
// 限流参数走环境变量：主流程要跑十几次登录，把上限抬高；429 单独用内部端点重测。
process.env.LOGIN_MAX_ATTEMPTS = '1000'
process.env.LOGIN_WINDOW_MS = String(60 * 60 * 1000)

const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const bcrypt = require('bcryptjs')
const prisma = require('../src/prisma')
const config = require('../src/config')
const app = require('../src/index')
const { ERROR_CODES } = require('../src/utils/response')

let server
let base
const created = { userIds: [], auditIds: [], configKeys: [] }
const probe = {
  email: 'm10-auth@example.com',
  dup: 'm10-dup@example.com',
  passive: 'm10-passive@example.com',
  pwd: 'secret123',
}

// 解析 Set-Cookie，返回 { cookieHeader, attrs }
function takeCookie(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : []
  const hit = raw.find((c) => c.startsWith(`${config.COOKIE_NAME}=`))
  if (!hit) return { cookieHeader: '', attrs: '' }
  const [pair, ...rest] = hit.split(';')
  return { cookieHeader: pair, attrs: rest.map((s) => s.trim().toLowerCase()) }
}

async function api(method, pathName, { token, cookie, body, headers = {} } = {}) {
  const h = { ...headers }
  if (token) h.Authorization = `Bearer ${token}`
  if (cookie) h.Cookie = cookie
  if (body !== undefined) h['Content-Type'] = 'application/json'
  const res = await fetch(`${base}${pathName}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed, headers: res.headers, text }
}

async function expectCode(method, pathName, code, opts, note = '') {
  const res = await api(method, pathName, opts)
  assert.equal(res.body && res.body.code, code, `${method} ${pathName} ${note}：期望 ${code}，实得 ${res.status} ${JSON.stringify(res.body)}`)
  assert.equal(res.status, ERROR_CODES[code], `${method} ${pathName} HTTP 状态需取自 §2.4 注册表`)
  return res
}

async function login(email, password) {
  return api('POST', '/api/auth/callback/credentials', { body: { email, password } })
}

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  base = `http://127.0.0.1:${server.address().port}`
  // 幂等前置：清掉上一轮中断残留的同名探针账号，否则 E01 首条就 409
  const emails = [probe.email, probe.dup, probe.passive, 'm10-force@example.com', 'm10-normal@example.com', 'm10-ratelimit@example.com']
  const stale = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } })
  if (stale.length) {
    const ids = stale.map((s) => s.id)
    await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
  }
})

after(async () => {
  // Q4a：本文件写入的数据自行清理，且不碰种子账号（尤其 admin@localhost 的 mustChangePassword）
  const audits = await prisma.auditLog.findMany({ where: { userId: { in: created.userIds } }, select: { id: true } })
  await prisma.auditLog.deleteMany({ where: { id: { in: audits.map((a) => a.id) } } })
  await prisma.parentBinding.deleteMany({ where: { parentId: { in: created.userIds } } })
  await prisma.user.deleteMany({ where: { id: { in: created.userIds } } })
  if (created.configKeys.length) {
    await prisma.appConfig.deleteMany({ where: { key: { in: created.configKeys } } })
  }
  created.auditIds = audits.map((a) => a.id)
  await server.close()
  await prisma.$disconnect()
})

// ---------------------------------------------------------------- E01 注册

test('E01 注册：邮箱格式 / 密码策略 / 成功 201', async () => {
  await expectCode('POST', '/api/auth/register', 'COMMON_VALIDATION',
    { body: { email: 'not-an-email', password: probe.pwd, confirmPassword: probe.pwd } }, '缺点的邮箱')
  await expectCode('POST', '/api/auth/register', 'AUTH_PASSWORD_POLICY',
    { body: { email: probe.email, password: '12345', confirmPassword: '12345' } }, '不足 6 位')
  await expectCode('POST', '/api/auth/register', 'AUTH_PASSWORD_POLICY',
    { body: { email: probe.email, password: probe.pwd, confirmPassword: 'other123' } }, '两次不一致')

  const res = await api('POST', '/api/auth/register', {
    body: { email: probe.email.toUpperCase(), password: probe.pwd, confirmPassword: probe.pwd, name: 'M10 探针', stage: '高中', enrollYear: 2026 },
  })
  assert.equal(res.status, 201, res.text)
  assert.equal(res.body.email, probe.email, '邮箱应小写归一')
  assert.equal(res.body.role, 'USER')
  assert.ok(!('passwordHash' in res.body), '响应不得泄露口令散列')
  const row = await prisma.user.findUnique({ where: { email: probe.email } })
  created.userIds.push(row.id)
  assert.ok(await bcrypt.compare(probe.pwd, row.passwordHash), '必须 bcrypt 落库，不能明文')
  assert.equal(row.stage, '高中')
  assert.equal(row.enrollYear, 2026)
  assert.equal(row.mustChangePassword, false, '自助注册不应触发首登改密')
})

test('E01 重复邮箱 409 AUTH_EMAIL_DUPLICATE', async () => {
  const r1 = await api('POST', '/api/auth/register', { body: { email: probe.dup, password: probe.pwd } })
  assert.equal(r1.status, 201, r1.text)
  const row = await prisma.user.findUnique({ where: { email: probe.dup } })
  created.userIds.push(row.id)
  await expectCode('POST', '/api/auth/register', 'AUTH_EMAIL_DUPLICATE',
    { body: { email: `  ${probe.dup.toUpperCase()} `, password: probe.pwd } }, '归一后应撞同一账号')
})

test('E01 注册开关关闭 → 403 AUTH_REGISTRATION_CLOSED', async () => {
  const existed = await prisma.appConfig.findUnique({ where: { key: 'registration_open' } })
  if (!existed) created.configKeys.push('registration_open')
  await prisma.appConfig.upsert({
    where: { key: 'registration_open' },
    create: { key: 'registration_open', value: 'false' },
    update: { value: 'false' },
  })
  try {
    await expectCode('POST', '/api/auth/register', 'AUTH_REGISTRATION_CLOSED',
      { body: { email: 'm10-closed@example.com', password: probe.pwd } }, '开关为 false')
  } finally {
    await prisma.appConfig.upsert({
      where: { key: 'registration_open' },
      create: { key: 'registration_open', value: existed ? String(existed.value) : 'true' },
      update: { value: existed ? String(existed.value) : 'true' },
    })
  }
})

// ---------------------------------------------------------------- E02 登录

test('E02 登录：错密码与不存在的邮箱返回同一 401（不泄露存在性）', async () => {
  for (const body of [
    { email: probe.email, password: 'wrong-password' },
    { email: 'nobody@example.com', password: probe.pwd },
    { email: '', password: probe.pwd },
  ]) {
    const res = await login(body.email, body.password)
    assert.equal(res.status, 401, `${JSON.stringify(body)} → ${res.text}`)
    assert.equal(res.body.code, 'COMMON_UNAUTHORIZED')
  }
})

test('E02 成功登录种 httpOnly Cookie 且不回显口令', async () => {
  const res = await login(probe.email, probe.pwd)
  assert.equal(res.status, 200, res.text)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.user.mustChangePassword, false)
  const { cookieHeader, attrs } = takeCookie(res)
  //  后续 E03/E04/E05 复用这套凭据，先落变量再断言，避免一处失败级联成假 401
  probe.cookie = cookieHeader
  probe.token = res.body.token
  assert.ok(!JSON.stringify(res.body).includes('passwordHash'), '响应体不得含口令散列')
  assert.ok(cookieHeader.startsWith(`${config.COOKIE_NAME}=`), '应种会话 Cookie')
  assert.ok(attrs.includes('httponly'), 'Cookie 必须 httpOnly（需求行4）')
  assert.ok(attrs.some((a) => a.startsWith('samesite=lax')), 'Cookie 必须 SameSite=Lax')
})

test('E02 停用账号 401 AUTH_INACTIVE_USER', async () => {
  const r = await api('POST', '/api/auth/register', { body: { email: probe.passive, password: probe.pwd } })
  assert.equal(r.status, 201, r.text)
  const row = await prisma.user.findUnique({ where: { email: probe.passive } })
  created.userIds.push(row.id)
  await prisma.user.update({ where: { id: row.id }, data: { isActive: false } })
  await expectCode('POST', '/api/auth/callback/credentials', 'AUTH_INACTIVE_USER',
    { body: { email: probe.passive, password: probe.pwd } }, 'isActive=false')
})

test('E02 首登 mustChangePassword → 428，但 Cookie 已种（改密端点可用）', async () => {
  const mail = 'm10-force@example.com'
  const r = await api('POST', '/api/auth/register', { body: { email: mail, password: probe.pwd } })
  assert.equal(r.status, 201, r.text)
  const row = await prisma.user.findUnique({ where: { email: mail } })
  created.userIds.push(row.id)
  await prisma.user.update({ where: { id: row.id }, data: { mustChangePassword: true } })

  const res = await login(mail, probe.pwd)
  assert.equal(res.status, 428, res.text)
  assert.equal(res.body.code, 'AUTH_MUST_CHANGE_PASSWORD')
  const { cookieHeader } = takeCookie(res)
  assert.ok(cookieHeader, '428 也必须先种 Cookie，否则改密端点无凭据')

  //  allowlist 之外一律 428
  await expectCode('GET', '/api/entries', 'AUTH_MUST_CHANGE_PASSWORD', { cookie: cookieHeader }, '业务端点')
  await expectCode('GET', '/api/admin/overview', 'AUTH_MUST_CHANGE_PASSWORD', { cookie: cookieHeader }, '管理端点')
  //  allowlist 之内可用
  const me = await api('GET', '/api/users/me', { cookie: cookieHeader })
  assert.equal(me.status, 200, me.text)
  assert.equal(me.body.id, row.id)

  //  E08 强制改密：策略与 E07 同口径
  await expectCode('POST', '/api/users/me/force-password', 'AUTH_PASSWORD_POLICY',
    { cookie: cookieHeader, body: { newPassword: '12345', confirmPassword: '12345' } }, '不足 6 位')
  const done = await api('POST', '/api/users/me/force-password', {
    cookie: cookieHeader, body: { newPassword: 'brand-new-1', confirmPassword: 'brand-new-1' },
  })
  assert.equal(done.status, 200, done.text)
  const after = await prisma.user.findUnique({ where: { id: row.id } })
  assert.equal(after.mustChangePassword, false)
  assert.ok(await bcrypt.compare('brand-new-1', after.passwordHash))

  //  改密后 mustChangePassword=false → E08 幂等拒绝，业务端点解封
  await expectCode('POST', '/api/users/me/force-password', 'COMMON_FORBIDDEN',
    { cookie: cookieHeader, body: { newPassword: 'another-2', confirmPassword: 'another-2' } }, '无需再强制改密')
  const unblocked = await api('GET', '/api/notebooks', { cookie: cookieHeader })
  assert.equal(unblocked.status, 200, unblocked.text)
})

// ---------------------------------------------------------------- 429 限流

test('E02 限流阈值由 config 承载（触发路径见 auth-rate-limit.test.js）', async () => {
  assert.equal(config.LOGIN_MAX_ATTEMPTS, 1000)
  const res = await login(probe.email, probe.pwd)
  assert.equal(res.status, 200, '抬高阈值后正常登录不应被限流：' + res.text)
  const rh = res.headers.get('RateLimit')
  assert.ok(!rh || !/"remaining":\s*0/.test(rh), '未触阈值时不应报告额度耗尽')
})

// ---------------------------------------------------------------- E03 / E04

test('E04 会话读取：无 Cookie / 坏 Cookie 均 200 且 user=null（公开端点）', async () => {
  const anon = await api('GET', '/api/auth/session')
  assert.equal(anon.status, 200, anon.text)
  assert.equal(anon.body.user, null)
  assert.equal(anon.body.expires, null)

  const bad = await api('GET', '/api/auth/session', { cookie: `${config.COOKIE_NAME}=not.a.jwt` })
  assert.equal(bad.status, 200, bad.text)
  assert.equal(bad.body.user, null, '坏 Cookie 必须静默降级，不能 500')

  const okRes = await api('GET', '/api/auth/session', { cookie: probe.cookie })
  assert.equal(okRes.status, 200, okRes.text)
  assert.equal(okRes.body.user.email, probe.email)
  assert.ok(okRes.body.expires, '应回 JWT 过期时间')
})

test('E03 登出清 Cookie，原 Cookie 与裸 Bearer 重放均被拒（BUG-LWW-20261017-01）', async () => {
  const out = await api('POST', '/api/auth/signout', { cookie: probe.cookie })
  assert.equal(out.status, 200, out.text)
  const { cookieHeader, attrs } = takeCookie(out)
  assert.ok(cookieHeader.endsWith('='), `清除应为空值：${cookieHeader}`)
  assert.ok(attrs.includes('path=/'), '清除属性需与种入一致')

  // 清除后的空值 Cookie → 匿名
  const sess = await api('GET', '/api/auth/session', { cookie: cookieHeader })
  assert.equal(sess.body.user, null)

  // 服务端凭证已注销：原 Cookie 重放解析不出会话，受保护端点两种重放方式一律 401
  const replaySess = await api('GET', '/api/auth/session', { cookie: probe.cookie })
  assert.equal(replaySess.body.user, null, '已注销的原始 Cookie 不应再解析出会话')
  await expectCode('GET', '/api/users/me', 'COMMON_UNAUTHORIZED', { cookie: probe.cookie }, '原 Cookie 重放')
  await expectCode('GET', '/api/users/me', 'COMMON_UNAUTHORIZED', { token: probe.token }, '裸 Bearer 重放')

  // 重新登录取新凭据，供后续 E05/E07 用例使用
  const fresh = await login(probe.email, probe.pwd)
  assert.equal(fresh.status, 200, fresh.text)
  probe.cookie = takeCookie(fresh).cookieHeader
  probe.token = fresh.body.token
})

// ---------------------------------------------------------------- E05 / E07

test('E05 users/me：无令牌 401；有令牌带 aiStatus 与 appVersion', async () => {
  await expectCode('GET', '/api/users/me', 'COMMON_UNAUTHORIZED', {}, '匿名')
  const res = await api('GET', '/api/users/me', { token: probe.token })
  assert.equal(res.status, 200, res.text)
  assert.equal(res.body.email, probe.email)
  assert.ok(res.body.aiStatus && typeof res.body.aiStatus.available === 'boolean', 'aiStatus 必须是布尔判定')
  assert.equal(res.body.appVersion, config.VERSION, '版本号唯一口径为服务端 package.json')
})

test('E07 凭旧密码改密：旧密码错 401，成功后新密码可登录', async () => {
  const mail = 'm10-normal@example.com'
  const r = await api('POST', '/api/auth/register', { body: { email: mail, password: probe.pwd } })
  assert.equal(r.status, 201, r.text)
  const row = await prisma.user.findUnique({ where: { email: mail } })
  created.userIds.push(row.id)
  const { token } = (await login(mail, probe.pwd)).body

  await expectCode('POST', '/api/users/me/password', 'COMMON_UNAUTHORIZED',
    { token, body: { oldPassword: 'not-my-old', newPassword: 'rotated-1', confirmPassword: 'rotated-1' } }, '旧密码不正确')
  await expectCode('POST', '/api/users/me/password', 'AUTH_PASSWORD_POLICY',
    { token, body: { oldPassword: probe.pwd, newPassword: 'short' } }, '新密码不足 6 位')
  await expectCode('POST', '/api/users/me/password', 'AUTH_PASSWORD_POLICY',
    { token, body: { oldPassword: probe.pwd, newPassword: 'rotated-1', confirmPassword: 'rotated-2' } }, '两次不一致')

  const okRes = await api('POST', '/api/users/me/password', {
    token, body: { oldPassword: probe.pwd, newPassword: 'rotated-1', confirmPassword: 'rotated-1' },
  })
  assert.equal(okRes.status, 200, okRes.text)
  assert.equal((await login(mail, probe.pwd)).status, 401, '旧密码应失效')
  assert.equal((await login(mail, 'rotated-1')).status, 200, '新密码应可用')
})

// ---------------------------------------------------------------- 审计

test('登录与注册写审计流水（前端不再自打日志，§6.12 行 56）', async () => {
  const rows = await prisma.auditLog.findMany({
    where: { userId: { in: created.userIds }, action: { in: ['USER_LOGIN', 'USER_REGISTER'] } },
    select: { id: true, action: true, userId: true },
  })
  assert.ok(rows.some((x) => x.action === 'USER_REGISTER'), '注册应有 USER_REGISTER 审计')
  assert.ok(rows.some((x) => x.action === 'USER_LOGIN'), '登录应有 USER_LOGIN 审计')
})
