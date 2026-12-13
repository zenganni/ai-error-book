import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import store from '../../store'
import FormulaRenderer from '../../components/common/FormulaRenderer'
import { getSession, setCursor, pushResult, startSession } from '../../utils/reviewSession'
import { useToast } from '../../components/common/Toast'

/**
 * M08A 复习回忆（移动端）
 * 先看题干回忆，再揭示答案自评；自评走 E38 由服务端推进轮次与下次复习日期。
 */
const JUDGES = [
  { key: '掌握', cls: 'bg-successBg text-success border-success', label: '记住了，推进复习节点' },
  { key: '模糊', cls: 'bg-upload text-primaryDark border-primary', label: '有点模糊，明天再来' },
  { key: '不会', cls: 'bg-tagPink text-primaryDark border-primaryDark', label: '完全不会，重排复习' },
]

export default function MReviewAnswer() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const entryId = Number(params.get('entry')) || null
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)

  const question = useMemo(() => store.getQuestion(entryId), [entryId])
  const session = useMemo(() => getSession(), [])

  if (!question) {
    return (
      <div className="px-4 py-5">
        <h1 className="text-[20px] font-semibold text-ink">复习</h1>
        <p className="mt-4 text-[12px] text-sub">这道题不在快照里，回到队列重新选择。</p>
        <button onClick={() => navigate('/m/review')} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">返回今日复习</button>
      </div>
    )
  }

  const queue = session?.entryIds?.length ? session.entryIds : [question.id]
  const idx = queue.indexOf(question.id)
  const nextId = idx >= 0 && idx < queue.length - 1 ? queue[idx + 1] : null

  const submit = async (key) => {
    if (busy) return
    setBusy(true)
    try {
      const r = await store.submitReview(question.id, key)
      if (!r) return
      pushResult({ entryId: question.id, result: key, masteryAfter: r.mastery, nextReview: r.nextReview, round: r.log?.round, title: question.title })
      setCursor(idx + 1)
      toast.success(`已记录：${r.mastery} · 下次 ${r.nextReview}`)
      if (nextId) {
        setRevealed(false)
        const next = new URLSearchParams(params)
        next.set('entry', String(nextId))
        setParams(next, { replace: true })
      } else {
        navigate('/m/review/complete')
      }
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-5">
      <div className="flex items-center justify-between">
        <h1 className="text-[20px] font-semibold text-ink">复习 {idx + 1} / {queue.length}</h1>
        <span className="text-[11px] text-sub">{question.mastery} · 第 {(question.reviewStage ?? 0) + 1} 轮</span>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${((idx + 1) / queue.length) * 100}%` }} /></div>
      <div className="mt-4 rounded-lg12 border border-line bg-surface p-5">
        <div className="text-[11px] text-sub">先独立回忆</div>
        <div className="mt-3 whitespace-pre-line text-[16px] leading-relaxed text-ink"><FormulaRenderer content={question.question || question.title} /></div>
      </div>
      {revealed ? (
        <div className="mt-4 rounded-lg12 border border-primary bg-upload p-5">
          <div className="text-[11px] text-primaryDark">参考答案</div>
          <div className="mt-2 whitespace-pre-line text-[15px] text-ink"><FormulaRenderer content={question.answer} /></div>
          {question.analysis && (
            <>
              <div className="mt-3 text-[11px] text-primaryDark">解析</div>
              <div className="mt-2 whitespace-pre-line text-[13px] text-ink"><FormulaRenderer content={question.analysis} /></div>
            </>
          )}
        </div>
      ) : (
        <button onClick={() => setRevealed(true)} className="mt-4 h-10 w-full rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">翻看答案与解析</button>
      )}
      <div className="mt-5 flex flex-col gap-3">
        {revealed && JUDGES.map((j) => (
          <button key={j.key} onClick={() => submit(j.key)} disabled={busy} className={`h-10 rounded-lg border text-[13px] font-medium hover:opacity-90 disabled:opacity-50 ${j.cls}`}>{j.label}</button>
        ))}
        <button
          onClick={() => {
            if (!session) startSession([{ entryId: question.id }])
            navigate('/m/review/complete')
          }}
          className="h-10 rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas"
        >
          结束本轮
        </button>
      </div>
    </div>
  )
}
