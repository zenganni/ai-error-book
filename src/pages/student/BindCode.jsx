import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import parentApi from '../../api/parent'
import { useToast } from '../../components/common/Toast'

/**
 * 学生端 · 家长绑定码
 * - 调用 POST /api/parents/bindcode 生成 6 位数字码
 * - 展示绑定码 + 过期倒计时（24h 有效）
 * - 家长凭此码在家长端完成绑定
 */
export default function BindCode() {
  const navigate = useNavigate()
  const toast = useToast()
  const [code, setCode] = useState('')
  const [expiresAt, setExpiresAt] = useState(null)
  const [remaining, setRemaining] = useState('')
  const [loading, setLoading] = useState(false)
  const timerRef = useRef(null)

  const clearTimer = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
  }

  useEffect(() => () => clearTimer(), [])

  const updateCountdown = (exp) => {
    const tick = () => {
      const diff = new Date(exp).getTime() - Date.now()
      if (diff <= 0) {
        setRemaining('已过期')
        clearTimer()
        return
      }
      const h = Math.floor(diff / 3600000)
      const m = Math.floor((diff % 3600000) / 60000)
      const s = Math.floor((diff % 60000) / 1000)
      setRemaining(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`)
    }
    tick()
    clearTimer()
    timerRef.current = setInterval(tick, 1000)
  }

  const handleGenerate = async () => {
    setLoading(true)
    try {
      const res = await parentApi.generateBindCode()
      setCode(res.code)
      setExpiresAt(res.expiresAt)
      updateCountdown(res.expiresAt)
      toast.success('绑定码已生成')
    } catch (e) {
      toast.error(e.message || '生成失败')
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      toast.success('已复制到剪贴板')
    } catch {
      toast.error('复制失败，请手动抄写')
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">家长绑定码</h1>
          <p className="mt-3 text-xs text-sub">生成 6 位绑定码，家长凭码绑定你的学习数据（24 小时内有效）。</p>
        </div>
        <button onClick={() => navigate('/student')} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">返回工作台</button>
      </div>

      <div className="mt-6 max-w-md rounded-xl border border-line bg-surface p-8">
        {code ? (
          <div className="text-center">
            <div className="text-xs text-sub">当前绑定码</div>
            <div className="mt-3 text-5xl font-bold tracking-[0.2em] text-ink">{code}</div>
            <div className="mt-4 text-sm text-sub">
              {remaining === '已过期' ? (
                <span className="text-red-500">绑定码已过期，请重新生成</span>
              ) : (
                <>剩余有效时间：<span className="font-mono text-primaryDark">{remaining}</span></>
              )}
            </div>
            <div className="mt-6 flex justify-center gap-3">
              <button onClick={handleCopy} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">复制绑定码</button>
              <button onClick={handleGenerate} disabled={loading} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90 disabled:opacity-60">
                {loading ? '生成中…' : '重新生成'}
              </button>
            </div>
            <p className="mt-6 text-xs text-sub">将此绑定码发给家长，家长在「家长端 → 绑定孩子」输入即可关联。</p>
          </div>
        ) : (
          <div className="text-center">
            <p className="text-sm text-sub">点击下方按钮生成家长绑定码。</p>
            <button onClick={handleGenerate} disabled={loading} className="mt-6 h-11 rounded-lg bg-primary px-8 text-sm text-white hover:opacity-90 disabled:opacity-60">
              {loading ? '生成中…' : '生成绑定码'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
