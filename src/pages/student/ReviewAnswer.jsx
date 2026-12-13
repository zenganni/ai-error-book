import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'
import FormulaRenderer from '../../components/common/FormulaRenderer'
import { getSession, setCursor, pushResult, startSession } from '../../utils/reviewSession'

/**
 * D29 复习回忆作答
 * 第一阶段：仅展示题干，先回忆并写下思路（不看答案）
 * 第二阶段：揭示答案与解析，对照后自评「已掌握 / 有点模糊 / 完全不会」
 * 自评即调用 store.submitReview（E38），由服务端按 1-2-4-8-15-30 推进下次复习日期与掌握度。
 */
const SELF_JUDGE = [
  { key: '掌握', labelKey: 'review.mastered', cls: 'bg-successBg text-success border-success' },
  { key: '模糊', labelKey: 'review.fuzzy', cls: 'bg-upload text-primaryDark border-primary' },
  { key: '不会', labelKey: 'review.unknown', cls: 'bg-tagPink text-primaryDark border-primaryDark' },
]

export default function ReviewAnswer() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const [entryId, setEntryId] = useState(Number(params.get('entry')) || null)
  const [revealed, setRevealed] = useState(false)
  const [recall, setRecall] = useState('')
  const [last, setLast] = useState(null)
  const [busy, setBusy] = useState(false)

  const question = useMemo(() => store.getQuestion(entryId), [entryId])
  const session = useMemo(() => getSession(), [])

  // URL 变化时同步当前题（前进 / 后退 / 刷新）
  useEffect(() => {
    const p = Number(params.get('entry'))
    if (p && p !== entryId) {
      setEntryId(p)
      setRevealed(false)
      setRecall('')
      setLast(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  if (!question) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <EmptyState icon="🔁" title={t('review.noQuestion')} desc={t('review.noQuestionDesc')} action={t('review.queueTitle')} onAction={() => navigate('/student/review')} />
      </div>
    )
  }

  // 队列来自复习会话；直接进入单题时以本题组队
  const queue = session?.entryIds?.length ? session.entryIds : [question.id]
  const idx = queue.indexOf(question.id)
  const nextId = idx >= 0 && idx < queue.length - 1 ? queue[idx + 1] : null
  const doneCount = idx + 1

  const submit = async (result) => {
    if (busy) return
    setBusy(true)
    try {
      const r = await store.submitReview(question.id, result)
      if (!r) return
      setLast(r)
      pushResult({ entryId: question.id, result, masteryAfter: r.mastery, nextReview: r.nextReview, round: r.log?.round, title: question.title })
      setCursor(idx + 1)
      toast.success(t('review.judged', { mastery: r.mastery, date: r.nextReview }))
      if (nextId) {
        setTimeout(() => {
          setEntryId(nextId)
          setRevealed(false)
          setRecall('')
          setLast(null)
          // 同步 URL，保证刷新后仍停留在当前题
          navigate(`/student/review/answer?entry=${nextId}`, { replace: true })
        }, 300)
      } else {
        navigate('/student/review/complete')
      }
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('review.answerTitle')}</h1>
          <p className="mt-3 text-[12px] text-sub">{t('review.recallStage')}</p>
        </div>
        <span className="text-[12px] text-sub">{t('ocr.sliceTotal', { current: doneCount, total: queue.length })}</span>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${queue.length ? (idx / queue.length) * 100 : 0}%` }} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 题干 */}
        <div className="rounded-lg12 border border-line bg-surface p-6">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-sub">{t('review.stem')}</span>
            <span className="text-[11px] text-sub">{question.mastery} · {t('review.roundShort', { round: (question.reviewStage ?? 0) + 1, interval: store.reviewIntervals[Math.min(question.reviewStage ?? 0, store.reviewIntervals.length - 1)] })}</span>
          </div>
          <div className="mt-3 whitespace-pre-line text-[15px] text-ink">
            <FormulaRenderer content={question.question || question.title} />
          </div>
          {question.maskNote && <div className="mt-3 text-[12px] text-sub">{question.maskNote}</div>}
        </div>

        {/* 回忆 / 答案 */}
        <div className="rounded-lg12 border border-line bg-surface p-6">
          {!revealed ? (
            <>
              <span className="text-[12px] text-sub">{t('review.recallBox')}</span>
              <textarea
                value={recall}
                onChange={(e) => setRecall(e.target.value)}
                className="mt-3 min-h-[180px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary"
                placeholder={t('review.recallPlaceholder')}
              />
              <button onClick={() => setRevealed(true)} className="mt-4 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">
                {t('review.revealAnswer')}
              </button>
            </>
          ) : (
            <>
              <div className="text-[12px] text-sub">{t('review.answerLabel')}</div>
              <div className="mt-3 whitespace-pre-line text-[14px] text-ink">
                <FormulaRenderer content={question.answer} />
              </div>
              {question.analysis && (
                <>
                  <div className="mt-4 text-[12px] text-sub">{t('review.analysisLabel')}</div>
                  <div className="mt-2 text-[13px] text-ink">
                    <FormulaRenderer content={question.analysis} />
                  </div>
                </>
              )}
              {recall && (
                <>
                  <div className="mt-4 text-[12px] text-sub">{t('review.myRecall')}</div>
                  <div className="mt-2 whitespace-pre-line text-[13px] text-sub">{recall}</div>
                </>
              )}
              <div className="mt-5">
                <div className="text-[13px] text-ink">{t('review.selfJudge')}</div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {SELF_JUDGE.map((j) => (
                    <button
                      key={j.key}
                      onClick={() => submit(j.key)}
                      disabled={busy}
                      className={`h-11 rounded-lg border text-[13px] font-medium hover:opacity-90 disabled:opacity-50 ${j.cls}`}
                    >
                      {t(j.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
              {last && (
                <div className="mt-4 rounded-md bg-muted px-3 py-2 text-[12px] text-ink">
                  {t('review.judgedHint', { mastery: last.mastery, date: last.nextReview })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student/review')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('review.backToQueue')}</button>
        <div className="flex gap-3">
          <button
            onClick={() => {
              pushResult({ entryId: question.id, result: '跳过', masteryAfter: question.mastery, round: (question.reviewStage ?? 0) + 1, title: question.title })
              if (nextId) navigate(`/student/review/answer?entry=${nextId}`, { replace: true })
              else navigate('/student/review/complete')
            }}
            className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas"
          >
            {t('review.skip')}
          </button>
          <button
            onClick={() => { if (!session) startSession([{ entryId: question.id }]); navigate('/student/review/complete') }}
            className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90"
          >
            {t('review.finishRound')}
          </button>
        </div>
      </div>
    </div>
  )
}
