import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUpload } from '../../context/UploadContext'
import { analyzeCapture } from '../../utils/captureAnalysis'
import { bakeImageData } from '../../utils/imageTransform'

/**
 * M03 裁剪图片（移动端）
 * 旋转/翻转烘焙后走 E09 上传 + E25 分析，结果交给校对页。
 */
export default function MCrop() {
  const navigate = useNavigate()
  const { imageData, fileName, update } = useUpload()
  const [rotation, setRotation] = useState(0)
  const [flipH, setFlipH] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!imageData) {
    return (
      <div className="px-4 py-5">
        <h1 className="text-[20px] font-semibold text-ink">裁剪图片</h1>
        <p className="mt-4 text-[12px] text-sub">还没有图片，请先拍照或选择。</p>
        <button onClick={() => navigate('/m/upload')} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">去上传</button>
      </div>
    )
  }

  const analyze = async () => {
    setBusy(true)
    setError('')
    try {
      let source = imageData
      if (rotation !== 0 || flipH) {
        source = await bakeImageData(imageData, { rotation, flipH, scale: 100, offset: { x: 0, y: 0 }, cropRatio: 1 })
        update({ imageData: source })
      }
      const { imageId, imageUrl, aiResult } = await analyzeCapture(source, { fileName: fileName || 'capture.jpg' })
      update({ imageId, imageUrl, aiResult, crop: { rotation, flipH, scale: 100, offset: { x: 0, y: 0 } } })
      navigate('/m/proofread')
    } catch (e) {
      setError(e?.message || 'AI 分析失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">裁剪图片</h1>
      <p className="mt-1 text-[12px] text-sub">调整到只保留一道题。</p>
      <div className="mt-5 flex aspect-square items-center justify-center overflow-hidden rounded-lg12 border border-line bg-muted">
        <img
          src={imageData}
          alt="裁剪预览"
          className="max-h-[85%] max-w-[85%] transition-transform"
          style={{ transform: `rotate(${rotation}deg) scaleX(${flipH ? -1 : 1})` }}
        />
      </div>
      <div className="mt-4 flex justify-center gap-2">
        <button onClick={() => setRotation((r) => r - 90)} className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas">左转</button>
        <button onClick={() => setRotation((r) => r + 90)} className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas">右转</button>
        <button onClick={() => setFlipH((f) => !f)} className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas">翻转</button>
        <button onClick={() => { setRotation(0); setFlipH(false) }} className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas">还原</button>
      </div>
      {error && <p className="mt-3 rounded-md bg-tagPink px-3 py-2 text-[12px] text-primaryDark">{error}</p>}
      <button onClick={analyze} disabled={busy} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-50">
        {busy ? '分析中…' : '开始 AI 分析'}
      </button>
    </div>
  )
}
