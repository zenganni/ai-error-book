// AI 上游密钥的可逆加密盒（AES-256-GCM）。
// 用途：E66 保存管理员填写的上游 API Key，网关真实调用时再解出来；
//       bcrypt 单向哈希不可逆，无法承担该职责（见 ADMIN-001 修复说明）。
// 密文格式：v1:<ivB64>:<authTagB64>:<dataB64>（版本前缀，便于将来换算法）。
// 主密钥：process.env.AI_ENCRYPTION_KEY（32 字节 hex）；缺失或长度不对一律抛错。
const crypto = require('crypto')

const VERSION = 'v1'
const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16
// bcrypt 旧密文前缀（$2a$/$2b$/$2y$）：不可逆，解密时返回 null 提示重新录入
const BCRYPT_PREFIX = /^\$2[aby]\$/

/** 读取并校验主密钥（32 字节 hex），不合法直接抛明确错误 */
function loadKey() {
  const raw = process.env.AI_ENCRYPTION_KEY
  if (!raw) throw new Error('缺少 AI_ENCRYPTION_KEY 环境变量：请在 server/.env 配置 32 字节 hex 主密钥')
  const hex = String(raw).trim()
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('AI_ENCRYPTION_KEY 格式不合法：需为 64 位 hex（32 字节），当前长度 ' + hex.length)
  }
  return Buffer.from(hex, 'hex')
}

/** 明文 → 密文（v1:<iv>:<tag>:<data>，各段 base64） */
function encryptSecret(plain) {
  if (plain === undefined || plain === null || String(plain) === '') {
    throw new Error('待加密内容不能为空')
  }
  const key = loadKey()
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':')
}

/**
 * 密文 → 明文。
 * · null/undefined → null
 * · 旧 bcrypt 密文（$2a$/$2b$…）→ null（不可逆，需管理员重新录入，不抛异常）
 * · 格式/版本不对、密钥不匹配、数据被篡改 → 抛错（绝不静默返回垃圾）
 */
function decryptSecret(cipherText) {
  if (cipherText === undefined || cipherText === null || String(cipherText) === '') return null
  const text = String(cipherText)
  if (BCRYPT_PREFIX.test(text)) return null

  const parts = text.split(':')
  if (parts.length !== 4) throw new Error('密文格式不合法：应为 v1:<iv>:<tag>:<data>')
  const [version, ivB64, tagB64, dataB64] = parts
  if (version !== VERSION) throw new Error(`密文版本不受支持：${version}`)

  const iv = Buffer.from(ivB64, 'base64')
  const tag = Buffer.from(tagB64, 'base64')
  const data = Buffer.from(dataB64, 'base64')
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error('密文结构损坏：iv/authTag 长度不对')

  const key = loadKey()
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  try {
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch (e) {
    throw new Error('密文校验失败：主密钥不匹配或数据已被篡改')
  }
}

module.exports = { encryptSecret, decryptSecret, ENVELOPE_VERSION: VERSION }
