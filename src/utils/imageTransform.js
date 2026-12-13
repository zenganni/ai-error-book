/**
 * 裁剪预览落图（E09 上传前）
 * 页面里的旋转 / 翻转 / 缩放 / 位移与虚线裁剪框只是 CSS 变换，
 * 直接上传原图会让服务端分析到与用户所见不一致的画面，故先烘焙一次。
 */
const CROP_RATIO = 0.7 // 对应预览框 inset-[15%]

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片读取失败，请重新选择'))
    img.src = src
  })
}

export async function bakeImageData(dataUrl, { rotation = 0, flipH = false, scale = 100, offset = { x: 0, y: 0 }, cropRatio = CROP_RATIO } = {}) {
  const img = await loadImage(dataUrl)
  const rad = ((rotation % 360) * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  const w = img.naturalWidth
  const h = img.naturalHeight
  const cw = Math.round(w * cos + h * sin)
  const ch = Math.round(w * sin + h * cos)

  const base = document.createElement('canvas')
  base.width = cw
  base.height = ch
  const ctx = base.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, cw, ch)
  const k = Math.max(0.3, Math.min(2, scale / 100))
  // 预览的位移是屏幕像素，按图宽等比换算到像素位移
  const px = (offset.x || 0) * (cw / 600)
  const py = (offset.y || 0) * (ch / 600)
  ctx.translate(cw / 2 + px, ch / 2 + py)
  ctx.rotate(rad)
  ctx.scale(flipH ? -k : k, k)
  ctx.drawImage(img, -w / 2, -h / 2, w, h)

  const boxW = Math.round(cw * CROP_RATIO)
  const boxH = Math.round(ch * CROP_RATIO)
  const out = document.createElement('canvas')
  out.width = boxW
  out.height = boxH
  out.getContext('2d').drawImage(base, (cw - boxW) / 2, (ch - boxH) / 2, boxW, boxH, 0, 0, boxW, boxH)
  return out.toDataURL('image/jpeg', 0.85)
}

export { CROP_RATIO }

/** 读文件为 dataURL（相册/拍照选择的原图预览） */
export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('图片读取失败，请重新选择'))
    reader.readAsDataURL(file)
  })
}

/** 上传前压缩：长边限 maxSide，统一转 JPEG（E09 单文件上限 20MB） */
export async function compressDataUrl(dataUrl, maxSide = 2048) {
  const img = await loadImage(dataUrl)
  let { naturalWidth: w, naturalHeight: h } = img
  if (w <= maxSide && h <= maxSide) return dataUrl
  if (w > h) { w = maxSide; h = Math.round((h * maxSide) / img.naturalWidth) }
  else { h = maxSide; w = Math.round((w * maxSide) / img.naturalHeight) }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d').drawImage(img, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', 0.85)
}
