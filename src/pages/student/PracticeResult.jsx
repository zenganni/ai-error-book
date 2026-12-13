import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'
import FormulaRenderer from '../../components/common/FormulaRenderer'

/**
 * D26 练习结果与自判
 * - 对照参考答案判断本次作答是否正确
 * - 判定写入练习记录（E34，用于练习统计与难度正确率）
 */
export default function PracticeResult() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const id = Number(params.get('q'))
  const setIds = (params.get('set') || '').split(',').filter(Boolean).map(Number)
  const [judged, setJudged] = useState(false)
  const [busy, setBusy] = useState(false)

  const question = useMemo(() => store.getPracticeQuestion(id), [id])

  if (!question) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <EmptyState icon="📄" title={t('practice.noRecord')} desc={t('practice.noRecordDesc')} action={t('similar.title')} onAction={() => navigate('/student/similar')} />
      </div>
    )
  }

  const siblings = setIds.length ? setIds : [question.id]
  const idx = siblings.indexOf(question.id)
  const nextId = siblings[idx + 1]

  const judge = async (correct) => {
    if (busy || judged) return
    setBusy(true)
    try {
      const record = await store.judgePractice(question.id, correct)
      setJudged(true)
      toast.success(correct ? t('practice.recordedRight') : t('practice.recordedWrong'))
      if (nextId) {
        setTimeout(() => navigate(`/student/similar/answer?q=${nextId}&set=${siblings.join(',')}`), 400)
      }
      return record
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('practice.resultTitle')}</h1>
      <p className="mt-3 text-[12px] text-sub">{t('practice.resultSubtitle')}</p>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg12 border border-line bg-surface p-6">
          <div className="text-[12px] text-sub">{t('practice.myAnswer')}</div>
          <div className="mt-3 whitespace-pre-line text-[14px] text-ink">
            <FormulaRenderer content={question.myAnswer || t('practice.noAnswer')} />
          </div>
        </div>
        <div className="rounded-lg12 border border-line bg-surface p-6">
          <div className="text-[12px] text-sub">{t('practice.reference')}</div>
          <div className="mt-3 whitespace-pre-line text-[14px] text-ink">
            <FormulaRenderer content={question.answer} />
          </div>
          {question.analysis && (
            <>
              <div className="mt-4 text-[12px] text-sub">{t('practice.analysis')}</div>
              <div className="mt-2 text-[13px] text-ink">
                <FormulaRenderer content={question.analysis} />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
        <div className="text-[13px] text-ink">{t('practice.selfJudge')}</div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            onClick={() => judge(false)}
            disabled={judged || busy}
            className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas disabled:opacity-50"
          >
            {t('practice.judgeWrong')}
          </button>
          <button
            onClick={() => judge(true)}
            disabled={judged || busy}
            className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-50"
          >
            {t('practice.judgeRight')}
          </button>
        </div>
        {judged && (
          <div className="mt-4 flex flex-wrap gap-3">
            <button onClick={() => navigate('/student/practice/history')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('similar.viewHistory')}</button>
            <button onClick={() => navigate('/student/similar')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('similar.generate')}</button>
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate(`/student/similar/answer?q=${question.id}&set=${siblings.join(',')}`)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('practice.backToAnswer')}</button>
        <button onClick={() => navigate('/student/practice/history')} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('practice.historyTitle')}</button>
      </div>
    </div>
  )
}
