import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'

/**
 * D24 举一反三设置
 * - 基于当前错题的知识点 + 难度生成变式题
 * - 四档难度选择器（简单 / 适中 / 困难 / 挑战）
 * - 生成中 loading 动画，失败可重试（E32 后端落库，失败由服务端报错驱动重试）
 */
const DIFFICULTIES = [
  { level: '简单', key: 'easy' },
  { level: '适中', key: 'medium' },
  { level: '困难', key: 'hard' },
  { level: '挑战', key: 'challenge' },
]

export default function SimilarSetup() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()

  const questions = store.getQuestions()
  const entryId = Number(params.get('entry')) || questions[0]?.id
  const source = useMemo(() => store.getQuestion(entryId) || questions[0], [entryId])

  const [difficulty, setDifficulty] = useState('适中')
  const [count, setCount] = useState(4)
  const [busy, setBusy] = useState(false)

  if (!source) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <EmptyState icon="📘" title={t('similar.noSource')} desc={t('similar.noSourceDesc')} action={t('nav.notebook')} onAction={() => navigate('/student/notebook')} />
      </div>
    )
  }

  const history = store.getReviewLogs(source.id)
  const generatedForSource = store.getPracticeQuestions(source.id)

  const generate = async () => {
    if (busy) return
    setBusy(true)
    try {
      const created = await store.generateSimilar({ entryId: source.id, difficulty, count })
      if (!created.length) {
        toast.error(t('similar.generateFailed'))
        return
      }
      toast.success(t('similar.generated', { count: created.length }))
      navigate(`/student/similar/answer?q=${created[0].id}&set=${created.map((c) => c.id).join(',')}`)
    } catch (e) {
      toast.error(e?.message || t('similar.generateFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('similar.title')}</h1>
      <p className="mt-3 text-[12px] text-sub">{t('similar.subtitle')}</p>

      {/* 来源题目 */}
      <div className="mt-6 rounded-lg12 border border-line bg-surface p-6 md:max-w-3xl">
        <div className="flex items-center justify-between">
          <div className="text-[12px] text-sub">{t('similar.source')}</div>
          <button onClick={() => navigate(`/student/question/${source.id}`)} className="text-[12px] text-primaryDark">{t('similar.viewSource')}</button>
        </div>
        <div className="mt-3 text-[15px] text-ink">{source.title}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(source.tags || []).map((tag) => (
            <span key={tag} className="flex h-[24px] items-center rounded-md bg-upload px-2 text-[11px] text-primaryDark">{tag}</span>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-[12px] text-sub sm:grid-cols-4">
          <div>{t('similar.masteryLabel')}：<span className="text-ink">{source.mastery}</span></div>
          <div>{t('similar.subject')}：<span className="text-ink">{source.subject || '—'}</span></div>
          <div>{t('similar.gradeLabel')}：<span className="text-ink">{source.grade || '—'}</span></div>
          <div>{t('similar.reviewCount')}：<span className="text-ink">{history.length}</span></div>
        </div>
      </div>

      {/* 四档难度 */}
      <div className="mt-6 md:max-w-3xl">
        <div className="text-[13px] text-sub">{t('similar.difficulty')}</div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {DIFFICULTIES.map((d) => (
            <button
              key={d.level}
              onClick={() => setDifficulty(d.level)}
              aria-pressed={difficulty === d.level}
              className={`rounded-lg12 border p-4 text-left transition-colors ${difficulty === d.level ? 'border-primary bg-upload' : 'border-line bg-surface hover:bg-canvas'}`}
            >
              <div className="text-[15px] font-semibold text-ink">{t(`similar.difficultyLevels.${d.key}`)}</div>
              <div className="mt-2 text-[12px] text-sub">{t(`similar.difficultyDesc.${d.key}`)}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 数量 */}
      <div className="mt-6 md:max-w-3xl">
        <div className="text-[13px] text-sub">{t('similar.count')}</div>
        <div className="mt-3 flex gap-2">
          {[2, 4, 6, 8].map((n) => (
            <button
              key={n}
              onClick={() => setCount(n)}
              className={`h-9 w-14 rounded-lg border text-[13px] ${count === n ? 'border-primary bg-upload text-primaryDark' : 'border-line bg-surface text-ink hover:bg-canvas'}`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      {/* 已有生成记录 */}
      {generatedForSource.length > 0 && (
        <div className="mt-6 text-[12px] text-sub md:max-w-3xl">
          {t('similar.historyGenerated', { count: generatedForSource.length })}
          <button onClick={() => navigate('/student/practice/history')} className="ml-2 text-primaryDark">{t('similar.viewHistory')}</button>
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-3 md:max-w-3xl">
        <button onClick={() => navigate(`/student/question/${source.id}`)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.back')}</button>
        <button onClick={generate} disabled={busy} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-60">
          {busy ? t('similar.generating') : t('similar.generate')}
        </button>
      </div>

      {busy && (
        <div className="mt-4 flex items-center gap-3 text-[12px] text-sub md:max-w-3xl">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          {t('similar.generating')}
        </div>
      )}
    </div>
  )
}
