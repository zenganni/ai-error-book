/** 展示格式化（体积 / 百分比），store 门面与页面共用 */

export function fmtSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

/** 0–100 的比率保留一位小数（后端 rate 已是该口径，此处供本地派生复用） */
export function rate1(part, total) {
  const p = Number(part) || 0
  const t = Number(total) || 0
  if (!t) return 0
  return Math.round((p / t) * 1000) / 10
}

export function fmtRate(value) {
  const n = Number(value)
  return `${Number.isFinite(n) ? n : 0}%`
}
