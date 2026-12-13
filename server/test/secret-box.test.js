// secretBox 往返与异常用例（AI 上游密钥可逆加密，服务端测试 D 组）。
// 运行：npm test
require('../src/config')
// 本套件统一使用固定主密钥：不依赖本机 .env，组员未配置 AI_ENCRYPTION_KEY 时 npm test 同样全绿
process.env.AI_ENCRYPTION_KEY = 'b'.repeat(64)
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { encryptSecret, decryptSecret } = require('../src/utils/secretBox')

const ALT_KEY = 'a'.repeat(64)

/** 临时换主密钥执行，跑完还原（注意 undefined 要 delete 而不是赋字符串） */
function withKey(key, fn) {
  const prev = process.env.AI_ENCRYPTION_KEY
  if (key === undefined) delete process.env.AI_ENCRYPTION_KEY
  else process.env.AI_ENCRYPTION_KEY = key
  try {
    return fn()
  } finally {
    if (prev === undefined) delete process.env.AI_ENCRYPTION_KEY
    else process.env.AI_ENCRYPTION_KEY = prev
  }
}

test('secretBox：加解密往返得原文，且同明文两次密文不同', () => {
  const plain = 'id.secret-roundtrip-测试值-0123456789'
  const c1 = encryptSecret(plain)
  const c2 = encryptSecret(plain)
  assert.equal(decryptSecret(c1), plain)
  assert.equal(decryptSecret(c2), plain)
  assert.ok(c1.startsWith('v1:'), '密文带版本前缀')
  assert.notEqual(c1, c2, '随机 iv 使同明文密文不同')
})

test('secretBox：主密钥缺失或长度不对时抛错', () => {
  withKey(undefined, () => assert.throws(() => encryptSecret('x'), /AI_ENCRYPTION_KEY/))
  withKey('deadbeef', () => assert.throws(() => encryptSecret('x'), /AI_ENCRYPTION_KEY/))
})

test('secretBox：换主密钥后解密抛错（不静默返回垃圾）', () => {
  const cipher = encryptSecret('secret-value')
  withKey(ALT_KEY, () => assert.throws(() => decryptSecret(cipher), /主密钥不匹配|校验失败/))
})

test('secretBox：密文被篡改 / 格式非法均抛错', () => {
  const cipher = encryptSecret('secret-value')
  const parts = cipher.split(':')
  // 篡改数据段
  const tampered = [parts[0], parts[1], parts[2], Buffer.from('tampered').toString('base64')].join(':')
  assert.throws(() => decryptSecret(tampered), /校验失败/)
  // 段数不对 / 版本不认识
  assert.throws(() => decryptSecret('v1:aaaa'), /格式不合法/)
  assert.throws(() => decryptSecret('v9:aaaa:bbbb:cccc'), /版本不受支持/)
})

test('secretBox：旧 bcrypt 密文返回 null 而不是抛错', () => {
  assert.equal(decryptSecret('$2a$10$abcdefghijklmnopqrstuv'), null)
  assert.equal(decryptSecret('$2b$10$abcdefghijklmnopqrstuv'), null)
  assert.equal(decryptSecret(null), null)
  assert.equal(decryptSecret(''), null)
})
