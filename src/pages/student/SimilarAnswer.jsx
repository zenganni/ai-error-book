import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'
import FormulaRenderer from '../../components/common/FormulaRenderer'

/**
 * D25 相似题作答
 * - 先展示题干、隐藏答案（作答阶段不看答案）
 * - 作答区文本输入，支持 LaTeX 预览
 * - 同一批生成的题可「换一题」切换
 * - 提交作答写透 E33（服务端保存 userAnswer 后再进入自判页）
 */
export default function SimilarAnswer() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const idParam = params.get('q')
  const setIds = (params.get('set') || '').split(',').filter(Boolean).map(Number)

  const [currentId, setCurrentId] = useState(Number(idParam) || null)
  const [answer, setAnswer] = useState('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)

  const question = useMemo(() => store.getPracticeQuestion(currentId), [currentId])
  const siblings = setIds.length ? setIds : store.getPracticeQuestions().map((p) => p.id)

  if (!question) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <EmptyState
          icon="✏️"
          title={t('similar.noQuestion')}
          desc={t('similar.noQuestionDesc')}
          action={t('similar.generate')}
          onAction={() => navigate('/student/similar')}
        />
      </div>
    )
  }

  const goNext = () => {
    const idx = siblings.indexOf(question.id)
    const next = siblings[idx + 1]
    if (next) {
      setCurrentId(next)
      setAnswer('')
      setPreview(false)
    } else {
      toast.info(t('similar.setFinished'))
      navigate('/student/practice/history')
    }
  }

  const submit = async () => {
    if (busy) return
    if (!answer.trim()) {
      toast.error(t('similar.needAnswer'))
      return
    }
    setBusy(true)
    try {
      await store.answerPractice(question.id, answer.trim())
      navigate(`/student/similar/result?q=${question.id}&set=${siblings.join(',')}`)
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[27px] font-semibold leading-none text-ink">{t('similar.title')}</h1>
        <div className="flex items-center gap-2">
          <span className="flex h-[26px] items-center rounded-md bg-upload px-2.5 text-[11px] text-primaryDark">{t(`similar.difficultyLevels.${{ 简单: 'easy', 适中: 'medium', 困难: 'hard', 挑战: 'challenge' }[question.difficulty] || 'medium'}`)}</span>
          <span className="text-[12px] text-sub">
            {t('ocr.sliceTotal', { current: siblings.indexOf(question.id) + 1, total: siblings.length })}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <span className="flex h-[24px] items-center rounded-md bg-muted px-2 text-[11px] text-sub">{question.topic}</span>
        {(question.tags || []).map((tag) => (
          <span key={tag} className="flex h-[24px] items-center rounded-md bg-upload px-2 text-[11px] text-primaryDark">{tag}</span>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 题干（不含答案） */}
        <div className="rounded-lg12 border border-line bg-surface p-6">
          <div className="text-[12px] text-sub">{t('similar.questionStem')}</div>
          <div className="mt-3 whitespace-pre-line text-[15px] text-ink">
            <FormulaRenderer content={question.stem} />
          </div>
          <div className="mt-6 rounded-md bg-muted px-3 py-2 text-[11px] text-sub">{t('similar.answerHidden')}</div>
        </div>

        {/* 作答区 */}
        <div className="rounded-lg12 border border-line bg-surface p-6">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-sub">{t('similar.myProcess')}</span>
            <button onClick={() => setPreview((v) => !v)} className="text-[12px] text-primaryDark">
              {preview ? t('similar.editMode') : t('similar.previewMode')}
            </button>
          </div>
          {preview ? (
            <div className="mt-3 min-h-[220px] rounded-md border border-line bg-canvas p-3 text-[13px] text-ink">
              <FormulaRenderer content={answer || t('ocr.previewEmpty')} />
            </div>
          ) : (
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              className="mt-3 min-h-[220px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary"
              placeholder={t('similar.myProcessPlaceholder')}
            />
          )}
          <p className="mt-2 text-[11px] text-sub">{t('similar.latexHint')}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student/similar')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('similar.changeQuestion')}</button>
        <div className="flex gap-3">
          <button onClick={goNext} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('similar.skipThis')}</button>
          <button onClick={submit} disabled={busy} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-60">{t('similar.submitAndSee')}</button>
        </div>
      </div>
    </div>
  )
}
