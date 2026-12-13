/**
 * 试卷图像工具
 * 由于仓库内不携带扫描件素材，这里用 Canvas 合成一张「试卷」图，
 * 用于演示题框叠加、缩放平移、手写遮罩与切片。真实环境页面图为上传原图。
 */

const A4_W = 1240
const A4_H = 1754

/** 画一段模拟手写笔迹（蓝色，用于演示遮罩遮挡对象） */
function drawHandwriting(ctx, x, y, w) {
  ctx.save()
  ctx.strokeStyle = '#2b4bb5'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.beginPath()
  let cx = x
  ctx.moveTo(cx, y)
  let i = 0
  while (cx < x + w) {
    const step = 14 + ((i * 7) % 11)
    ctx.lineTo(cx + step, y + ((i % 2 === 0) ? -9 : 9) * (1 + (i % 3) * 0.3))
    cx += step
    i++
  }
  ctx.stroke()
  ctx.restore()
}

/**
 * 合成一张试卷图。
 * @returns {string} dataURL
 */
export function renderSyntheticPaper({ width = A4_W, height = A4_H, questions = 3, subject = '数学' } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  // 纸张
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, width - 2, height - 2)

  // 页眉
  ctx.fillStyle = '#1e293b'
  ctx.font = '600 34px "PingFang SC","Microsoft YaHei",sans-serif'
  ctx.fillText(`${subject} · 单元测试卷`, 96, 110)
  ctx.font = '20px "PingFang SC","Microsoft YaHei",sans-serif'
  ctx.fillStyle = '#64748b'
  ctx.fillText('姓名：____________   班级：____________   得分：__________', 96, 156)
  ctx.strokeStyle = '#cbd5e1'
  ctx.beginPath()
  ctx.moveTo(88, 184)
  ctx.lineTo(width - 88, 184)
  ctx.stroke()

  // 题目块：纵向位置与默认题框（y = 0.08 + i * 0.28）对齐，
  // 保证合成图与题框叠加层视觉一致
  const top = 0.08 * height
  const gap = 0.28 * height
  for (let i = 0; i < questions; i++) {
    const y = top + i * gap
    ctx.fillStyle = '#1e293b'
    ctx.font = '600 28px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillText(`${i + 1}.`, 96, y + 44)

    // 印刷体题干（灰条模拟）
    ctx.fillStyle = '#475569'
    const lineW = width - 260
    for (let l = 0; l < 2; l++) {
      const w = lineW * (l === 1 ? 0.62 : 1)
      ctx.fillRect(140, y + 26 + l * 34, w, 12)
    }
    // 选项/公式区域
    ctx.fillStyle = '#64748b'
    ctx.fillRect(140, y + 104, lineW * 0.78, 10)

    // 手写作答笔迹（遮罩的遮挡对象）
    drawHandwriting(ctx, 150, y + 218 + (i % 2) * 8, lineW * 0.5)
  }

  // 页脚
  ctx.fillStyle = '#94a3b8'
  ctx.font = '18px "PingFang SC","Microsoft YaHei",sans-serif'
  ctx.fillText(`第 ${1} 页 / 共 1 页`, width / 2 - 70, height - 56)

  return canvas.toDataURL('image/png')
}

/**
 * 按归一化框 {x,y,w,h}（0..1）从图像上裁切，输出 dataURL。
 * @param {string} imageUrl 原图 dataURL
 * @param {{x:number,y:number,w:number,h:number}} box
 * @param {{maskUrl?:string, blank?:boolean, scale?:number}} opts
 *        blank=true 时输出遮罩后的「空白切片」（该区域用白色覆盖）
 */
export function sliceImage(imageUrl, box, { maskUrl = null, blank = false, scale = 1 } = {}) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const sx = Math.round(box.x * img.width)
      const sy = Math.round(box.y * img.height)
      const sw = Math.max(1, Math.round(box.w * img.width))
      const sh = Math.max(1, Math.round(box.h * img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(sw * scale)
      canvas.height = Math.round(sh * scale)
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)

      if (blank) {
        // 空白切片：原图仅保留题框，抹去手写作答（用白色覆盖下半区）
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, Math.round(canvas.height * 0.62), canvas.width, Math.ceil(canvas.height * 0.38))
      }
      if (maskUrl) {
        const mask = new Image()
        mask.onload = () => {
          ctx.drawImage(mask, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/png'))
        }
        mask.onerror = () => resolve(canvas.toDataURL('image/png'))
        mask.src = maskUrl
      } else {
        resolve(canvas.toDataURL('image/png'))
      }
    }
    img.onerror = () => resolve('')
    img.src = imageUrl
  })
}

export { A4_W, A4_H }
