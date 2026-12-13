// 服务端凭证注销（BUG-LWW-20261017-01，P1 安全）：内存 Token 黑名单。
// 登出时把当前凭证登记进来直至其自然过期，withAuth 对黑名单内的 token 一律 401，
// 堵住「登出仅清 Cookie、裸 Bearer/原 Cookie 重放在剩余有效期内仍可用」的漏洞。
//
// 已知限制：黑名单随进程重启清空，重启后历史凭证在其剩余有效期内重新可用；
// 若需跨重启 / 多实例彻底失效，应升级为用户级会话版本（tokenVersion）方案。
const revoked = new Map() // token -> 过期时间戳(ms)

function prune() {
  const now = Date.now()
  for (const [token, exp] of revoked) {
    if (exp <= now) revoked.delete(token)
  }
}

function revoke(token, expMs) {
  if (!token) return
  revoked.set(token, expMs || Date.now() + 24 * 3600 * 1000)
  // 容量护栏：异常堆积时强制清理一次过期项
  if (revoked.size > 10000) prune()
}

function isRevoked(token) {
  if (!token) return false
  const exp = revoked.get(token)
  if (exp === undefined) return false
  if (exp <= Date.now()) {
    revoked.delete(token)
    return false
  }
  return true
}

module.exports = { revoke, isRevoked }
