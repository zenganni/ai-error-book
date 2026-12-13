// 幂等工具（ENG-002 §2.3）：仅 POST /api/notebooks/{id}/entries 强制 Idempotency-Key，服务端 24h 去重。
const store = new Map() // `${userId}:${key}` -> { status, body, createdAt }
const TTL = 24 * 3600 * 1000

function cleanup() {
  const now = Date.now()
  for (const [k, v] of store) {
    if (now - v.createdAt > TTL) store.delete(k)
  }
}

function replay(userId, key) {
  const hit = store.get(`${userId}:${key}`)
  return hit ? { status: hit.status, body: hit.body } : null
}

function save(userId, key, status, body) {
  cleanup()
  store.set(`${userId}:${key}`, { status, body, createdAt: Date.now() })
}

module.exports = { replay, save }
