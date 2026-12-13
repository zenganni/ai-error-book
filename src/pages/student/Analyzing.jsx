import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUpload } from '../../context/UploadContext'
import { analyzeCapture } from '../../utils/captureAnalysis'
import store from '../../store'

/**
 * D10 AI 分析中
 * - E09 上传图片拿到 imageId，E25 按图片哈希做单题分析（force 强刷）
 * - 结果 + imageId 存入 UploadContext，校对页据此入库
 * 进度条按耗时估算推进，真实请求返回前不超过 95%。
 */
const ESTIMATE_MS = 2400

export default function Analyzing() {
  const navigate = useNavigate()
  const { imageData, fileName, crop, update } = useUpload()
  const [progress, setProgress] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState('')
  const tickRef = useRef(null)
  const startRef = useRef(Date.now())

  const stop = () => { if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null } }

  const run = useCallback(async (force) => {
    setError('')
    startRef.current = Date.now()
    setProgress(0)
    stop()
    tickRef.current = setInterval(() => {
      const ms = Date.now() - startRef.current
      setElapsed(Math.round(ms / 1000))
      setProgress(Math.min(95, Math.round((ms / ESTIMATE_MS) * 100)))
    }, 120)
    try {
      const { imageId, imageUrl, aiResult } = await analyzeCapture(imageData, { fileName: fileName || 'capture.jpg', force })
      update({ imageId, imageUrl, aiResult, crop })
      stop()
      setProgress(100)
      navigate('/student/upload/proofread', { replace: true })
    } catch (e) {
      stop()
      setError(e?.message || String(e))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageData, fileName, crop])

  useEffect(() => {
    if (!imageData) {
      navigate('/student/upload', { replace: true })
      return undefined
    }
    run(false)
    return stop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (error) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <h1 className="text-[27px] font-semibold leading-none text-ink">AI 分析失败</h1>
        <div className="mt-6 rounded-xl border border-line bg-surface p-6">
          <p className="text-sm text-primaryDark">{error}</p>
          <p className="mt-2 text-xs text-sub">分析未成功时不会入库，可重试或换一张更清晰的图片。</p>
          <div className="mt-5 flex gap-3">
            <button onClick={() => navigate('/student/upload/crop')} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">回到裁剪</button>
            <button onClick={() => run(true)} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">重新分析</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">AI 正在分析</h1>
      <p className="mt-3 text-xs text-sub">识别题干、答案与解析，平均 15 秒内完成。</p>
      <div className="mt-12 flex flex-col items-center">
        <div className="relative h-16 w-16">
          <div className="h-16 w-16 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold text-ink">{progress}%</span>
        </div>
        <p className="mt-6 text-base text-ink">AI 正在分析你的题目…</p>
        <p className="mt-3 text-xs text-sub">已用 {elapsed} 秒</p>
        <div className="mt-6 h-2 w-64 overflow-hidden rounded-full bg-upload">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  )
}
