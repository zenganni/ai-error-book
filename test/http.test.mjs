// 请求层回归（附录 A 行 15：离线写必须显式失败；§2.3 会话钩子）
// 与后端测试分开跑：`npm run test:client`。BASE 缺省是相对路径 /api，Node 下无法解析，
// 因此本文件一律传绝对 URL（request() 对 ^https?: 直通）。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http2 from 'node:http'

const mod = await import('../src/api/http.js')
const { request, setSessionHooks, ApiError, ERROR_CODES } = mod

let server
let origin

function listen() {
  return new Promise((resolve) => {
    server = http2.createServer((req, res) => {
      const url = req.url || '/'
      if (url === '/ok') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ items: [1, 2], total: 2 }))
      } else if (url === '/nocontent') {
        res.writeHead(204)
        res.end()
      } else if (url === '/unauth') {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ code: 'COMMON_UNAUTHORIZED', message: '未登录或会话失效' }))
      } else if (url === '/mustchange') {
        res.writeHead(428, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ code: 'AUTH_MUST_CHANGE_PASSWORD', message: '首次登录请先修改密码' }))
      } else if (url === '/limited') {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '37' })
        res.end(JSON.stringify({ code: 'COMMON_RATE_LIMITED', message: '尝试次数过多，请稍后重试' }))
      } else if (url.startsWith('/echo')) {
        let raw = ''
        req.on('data', (c) => { raw += c })
        req.on('end', () => {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({
            method: req.method,
            url: req.url,
            cookie: req.headers.cookie || null,
            idem: req.headers['idempotency-key'] || null,
            body: raw || null,
          }))
        })
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('not found')
      }
    })
    server.listen(0, '127.0.0.1', () => {
      origin = `http://127.0.0.1:${server.address().port}`
      resolve()
    })
  })
}

before(listen)
after(async () => { await new Promise((r) => server.close(r)) })

test('2xx 返回裸业务数据，不加信封', async () => {
  const data = await request(`${origin}/ok`)
  assert.deepEqual(data, { items: [1, 2], total: 2 })
})

test('204 返回 null（DELETE 无 body）', async () => {
  assert.equal(await request(`${origin}/nocontent`, { method: 'DELETE' }), null)
})

test('一律 credentials include：Cookie 由浏览器托管，请求层不自造 Authorization', async () => {
  const r = await request(`${origin}/echo`, { method: 'PATCH', body: { a: 1 }, headers: { Cookie: 'aibook_token=abc' } })
  assert.equal(r.method, 'PATCH')
  assert.equal(r.cookie, 'aibook_token=abc')
  assert.equal(JSON.parse(r.body).a, 1, 'JSON 体应序列化')
})

test('Idempotency-Key 透传（E99 提交幂等）', async () => {
  const r = await request(`${origin}/echo`, { method: 'POST', body: {}, idempotencyKey: 'idem-1' })
  assert.equal(r.idem, 'idem-1')
})

test('query 组装：跳过空值，数组逗号合并', async () => {
  const r = await request(`${origin}/echo`, { query: { page: 2, roles: ['A', 'B'], empty: '', nil: null } })
  assert.equal(r.url, '/echo?page=2&roles=A%2CB')
})

test('非 JSON 错误体回落推导 code 与状态', async () => {
  await assert.rejects(
    () => request(`${origin}/nope`),
    (e) => {
      assert.ok(e instanceof ApiError)
      assert.equal(e.code, 'COMMON_NOT_FOUND')
      assert.equal(e.http, 404)
      assert.equal(ERROR_CODES[e.code], 404)
      assert.match(e.message, /HTTP 404/)
      return true
    },
  )
})

test('401 / 428 / 429 触发对应会话钩子，429 带 Retry-After 秒数', async () => {
  const seen = []
  setSessionHooks({
    onUnauthorized: (e) => seen.push(['401', e.code]),
    onMustChangePassword: (e) => seen.push(['428', e.code]),
    onRateLimited: (e) => seen.push(['429', e.code, e.retryAfterSeconds]),
  })
  for (const p of ['/unauth', '/mustchange', '/limited']) {
    await assert.rejects(() => request(`${origin}${p}`), ApiError)
  }
  assert.deepEqual(seen, [
    ['401', 'COMMON_UNAUTHORIZED'],
    ['428', 'AUTH_MUST_CHANGE_PASSWORD'],
    ['429', 'COMMON_RATE_LIMITED', 37],
  ], '三种会话状态必须各有唯一钩子，且 429 的等待秒数可被 UI 直接转述')
  setSessionHooks({ onUnauthorized: undefined, onMustChangePassword: undefined, onRateLimited: undefined })
})

test('离线写显式失败：fetch 抛错 → 502 COMMON_UPSTREAM，且不静默排队（Q5a）', async () => {
  await server.close()
  await assert.rejects(
    () => request(`${origin}/echo`, { method: 'POST', body: { x: 1 } }),
    (e) => {
      assert.ok(e instanceof ApiError)
      assert.equal(e.code, 'COMMON_UPSTREAM')
      assert.equal(e.http, 502)
      assert.equal(e.message, '网络不可达，请检查后端服务')
      return true
    },
  )
  await listen()
})
