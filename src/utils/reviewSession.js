/**
 * 复习会话临时状态（sessionStorage）
 * 在 复习队列 → 回忆作答 → 完成结算 之间传递本轮题目与自评结果。
 * 刷新页面可恢复；关闭标签页后清空（本轮复习结果已通过 store.submitReview 落库）。
 */
const KEY = 'ai-notebook-review-session'

function read() {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function write(data) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    /* 忽略写入失败 */
  }
}

/** 开始一轮复习 */
export function startSession(items) {
  const data = {
    startedAt: Date.now(),
    entryIds: items.map((i) => i.entryId),
    cursor: 0,
    results: [],
  }
  write(data)
  return data
}

export function getSession() {
  return read()
}

export function setCursor(cursor) {
  const data = read()
  if (!data) return null
  data.cursor = cursor
  write(data)
  return data
}

export function pushResult(result) {
  const data = read() || { entryIds: [], cursor: 0, results: [] }
  data.results.push(result)
  write(data)
  return data
}

export function clearSession() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* 忽略 */
  }
}

export { KEY as REVIEW_SESSION_KEY }
