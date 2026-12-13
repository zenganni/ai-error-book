/**
 * 图片工具：格式/大小校验、读取、前端压缩
 * 与需求行「单题上传 / 前端压缩」一致：长边 2048px、JPEG 质量 0.85、原图 >500KB 才压缩。
 */

export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_SIZE = 10 * 1024 * 1024
export const COMPRESS_MAX_SIDE = 2048
export const COMPRESS_TRIGGER_BYTES = 500 * 1024

/** 校验图片文件；通过返回 '' ，否则返回错误文案 */
export function validateImage(file) {
  if (!file) return '请选择图片'
  if (!ALLOWED_TYPES.includes(file.type)) return '仅支持 JPG / PNG / WebP 格式'
  if (file.size > MAX_SIZE) return '图片大小不能超过 10MB'
  return ''
}

/** 字节数格式化 */
export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

/** File → dataURL */
export function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => resolve(e.target.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

/**
 * 压缩 dataURL：长边缩至 maxSide，输出 JPEG。
 * 返回 { dataUrl, before, after, compressed }
 */
export function compressImage(dataUrl, { maxSide = COMPRESS_MAX_SIDE, quality = 0.85, triggerBytes = COMPRESS_TRIGGER_BYTES } = {}) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const before = dataUrl.length
      if (before <= triggerBytes) {
        resolve({ dataUrl, before, after: before, compressed: false })
        return
      }
      let { width, height } = img
      if (width > maxSide || height > maxSide) {
        if (width > height) {
          height = Math.round((height / width) * maxSide)
          width = maxSide
        } else {
          width = Math.round((width / height) * maxSide)
          height = maxSide
        }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(img, 0, 0, width, height)
      const out = canvas.toDataURL('image/jpeg', quality)
      resolve({ dataUrl: out, before, after: out.length, compressed: out.length < before })
    }
    img.onerror = () => resolve({ dataUrl, before: dataUrl.length, after: dataUrl.length, compressed: false })
    img.src = dataUrl
  })
}

/** 生成图片哈希（用于 AI 结果缓存键；真实环境用 pHash） */
export function imageFingerprint(name, size, dataUrl = '') {
  return `${name}|${size}|${dataUrl.slice(-64)}`
}
