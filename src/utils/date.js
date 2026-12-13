/**
 * 日期口径统一（ENG-002 §8 V3）
 * 传输层一律 ISO / 'YYYY-MM-DD'，快照与展示沿用页面既有的 'YYYY.MM.DD' 与 'YYYY.MM.DD HH:mm'。
 * 转换只允许发生在这里与 store 门面层，页面不接触 ISO。
 */

export const pad = (n) => String(n).padStart(2, '0')

/** 今天，格式 YYYY.MM.DD */
export function todayStr() {
  return fmtDay(new Date())
}

/** 现在，格式 YYYY.MM.DD HH:mm */
export function nowStr() {
  return fmtDateTime(new Date())
}

/** 解析 YYYY.MM.DD / YYYY-MM-DD / ISO 为 Date（无效返回 null）；纯日期按本地时区 */
export function parseDay(s) {
  if (!s) return null
  if (s instanceof Date) return Number.isNaN(s.getTime()) ? null : s
  const str = String(s).trim()
  const m = str.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/)
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return Number.isNaN(d.getTime()) ? null : d
  }
  const d = new Date(str)
  return Number.isNaN(d.getTime()) ? null : d
}

/** 在给定日期上加天数，返回 YYYY.MM.DD */
export function addDays(dateOrStr, days) {
  const d = dateOrStr instanceof Date ? new Date(dateOrStr) : parseDay(dateOrStr)
  const base = d || new Date()
  base.setDate(base.getDate() + days)
  return fmtDay(base)
}

/** 两个日期相差的天数（b - a） */
export function diffDays(a, b) {
  const da = a instanceof Date ? a : parseDay(a)
  const db = b instanceof Date ? b : parseDay(b)
  if (!da || !db) return 0
  return Math.round((db - da) / 86400000)
}

/** 展示日期：任意输入 → YYYY.MM.DD（无法解析返回空串） */
export function fmtDay(value) {
  const d = parseDay(value)
  if (!d) return ''
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

/** 展示时间：任意输入 → YYYY.MM.DD HH:mm */
export function fmtDateTime(value) {
  const d = parseDay(value)
  if (!d) return ''
  return `${fmtDay(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 回写服务端：任意输入 → YYYY-MM-DD（后端 date-only 字段，如作业截止日） */
export function isoDay(value) {
  const d = parseDay(value)
  if (!d) return null
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 回写服务端：任意输入 → ISO 8601 */
export function toIso(value) {
  const d = parseDay(value)
  return d ? d.toISOString() : null
}

/** 该日期是否已过去（按整天比较，含当日视为未过期） */
export function isPastDay(value) {
  const d = parseDay(value)
  if (!d) return false
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return d < today
}
