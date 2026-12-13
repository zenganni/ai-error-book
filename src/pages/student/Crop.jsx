import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUpload } from '../../context/UploadContext'
import { bakeImageData } from '../../utils/imageTransform'
import { useToast } from '../../components/common/Toast'

/**
 * D09 裁剪与旋转
 * - 旋转 90°、水平翻转
 * - 缩放滑块
 * - 边界微调（上下左右 ±1px）
 * - 确认后进入 AI 分析
 */
export default function Crop() {
  const navigate = useNavigate()
  const toast = useToast()
  const { imageData, update } = useUpload()

  const [rotation, setRotation] = useState(0)
  const [flipH, setFlipH] = useState(false)
  const [scale, setScale] = useState(100)
  const [offset, setOffset] = useState({ x: 0, y: 0 })

  if (!imageData) {
    toast.error('请先上传图片')
    navigate('/student/upload')
    return null
  }

  const handleConfirm = async () => {
    // 预览里的旋转/翻转/缩放/位移与虚线裁剪框都要落到实际上传的字节上，
    // 否则 E25 分析的是原图，用户看到的却是裁过的图。未动过控件时不重编码，
    // 保持原图字节（服务端按 sha256 命中缓存）。
    const dirty = rotation !== 0 || flipH || scale !== 100 || offset.x !== 0 || offset.y !== 0
    update({ crop: { rotation, flipH, scale, offset } })
    if (!dirty) {
      navigate('/student/upload/analyzing')
      return
    }
    try {
      const baked = await bakeImageData(imageData, { rotation, flipH, scale, offset })
      update({ imageData: baked })
      navigate('/student/upload/analyzing')
    } catch (e) {
      toast.error(e?.message || '图片处理失败，请重试')
    }
  }

  const nudge = (dir, delta = 2) => {
    setOffset((o) => ({
      x: o.x + (dir === '左' ? -delta : dir === '右' ? delta : 0),
      y: o.y + (dir === '上' ? -delta : dir === '下' ? delta : 0),
    }))
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">裁剪与旋转</h1>
      <p className="mt-3 text-xs text-sub">调整到只保留一道题。建议边界留出少量空白，便于识别。</p>

      <div className="mt-6 flex items-center gap-2 flex-wrap">
        {['上传图片', '裁剪与调整', 'AI 分析', '校对并保存'].map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs ${i <= 1 ? 'bg-primary text-white' : 'bg-muted text-sub'}`}>{i + 1}</div>
            <span className={`text-sm ${i <= 1 ? 'text-ink' : 'text-sub'}`}>{s}</span>
            {i < 3 && <span className="text-sub">→</span>}
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-line bg-muted">
            <img
              src={imageData}
              alt="裁剪预览"
              className="max-w-[85%] max-h-[85%] transition-transform"
              style={{
                transform: `rotate(${rotation}deg) scaleX(${flipH ? -1 : 1}) scale(${scale / 100}) translate(${offset.x}px, ${offset.y}px)`,
              }}
            />
            {/* 裁剪框 */}
            <div className="absolute inset-[15%] border-2 border-dashed border-primary pointer-events-none" />
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface p-6">
          <div className="text-sm font-semibold text-ink">操作</div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button onClick={() => setRotation((r) => r - 90)} className="h-10 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">向左旋转 90°</button>
            <button onClick={() => setRotation((r) => r + 90)} className="h-10 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">向右旋转 90°</button>
            <button onClick={() => setFlipH((f) => !f)} className="h-10 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">水平翻转</button>
            <button onClick={() => { setRotation(0); setFlipH(false); setScale(100); setOffset({ x: 0, y: 0 }) }} className="h-10 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">恢复初始</button>
          </div>
          <div className="mt-5">
            <label className="text-xs text-sub">缩放 {scale}%</label>
            <input type="range" min={30} max={150} value={scale} onChange={(e) => setScale(Number(e.target.value))} className="mt-2 w-full accent-primary" />
          </div>
          <div className="mt-5">
            <label className="text-xs text-sub">边界微调</label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <span />
              <button onClick={() => nudge('上')} className="h-9 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">上</button>
              <span />
              <button onClick={() => nudge('左')} className="h-9 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">左</button>
              <span className="flex items-center justify-center text-xs text-sub">±1px</span>
              <button onClick={() => nudge('右')} className="h-9 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">右</button>
              <span />
              <button onClick={() => nudge('下')} className="h-9 rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">下</button>
              <span />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-between">
        <button onClick={() => navigate('/student/upload')} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">上一步</button>
        <button onClick={handleConfirm} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">开始 AI 分析</button>
      </div>
    </div>
  )
}
