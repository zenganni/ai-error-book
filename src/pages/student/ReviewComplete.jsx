import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { getSession, clearSession } from '../../utils/reviewSession'

/**
 * D30 复习完成与结算
 * - 本轮统计：答对 / 答错 / 新掌握 / 跳过
 * - 掌握度推进展示（新题 → 复习中 → 已掌握）
 * - 展示每题下次复习日期，可回到队列继续
 */
export default function ReviewComplete() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [session] = useState(() => getSession())

  const results = session?.results || []
  const summary = useMemo(() => store.summarizeReview(results), [results])
  const today = useMemo(() => store.getTodayReview(), [])

  const advance = results.filter((r) => r.masteryAfter === '已掌握')

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('review.completeTitle')}</h1>
      <p className="mt-3 text-[12px] text-sub">{t('review.completeSubtitle')}</p>

      {results.length === 0 ? (
        <div className="mt-8 rounded-lg12 border border-line bg-surface p-8 text-center">
          <div className="text-[15px] text-ink">{t('review.noResult')}</div>
          <p className="mt-2 text-[12px] text-sub">{t('review.noResultDesc')}</p>
          <button onClick={() => navigate('/student/review')} className="mt-5 h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('review.queueTitle')}</button>
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { label: t('review.correctCount'), value: summary.correct, cls: 'text-success' },
              { label: t('review.wrongCount'), value: summary.wrong, cls: 'text-red-500' },
              { label: t('review.newlyMastered'), value: summary.newlyMastered, cls: 'text-primaryDark' },
              { label: t('review.skippedCount'), value: summary.skipped + summary.fuzzy, cls: 'text-sub' },
            ].map((c) => (
              <div key={c.label} className="rounded-lg12 border border-line bg-surface p-5">
                <div className="text-[12px] text-sub">{c.label}</div>
                <div className={`mt-2 text-[22px] font-semibold ${c.cls}`}>{c.value}</div>
              </div>
            ))}
          </div>

          {/* 掌握度推进 */}
          <div className="mt-6 rounded-lg12 border border-line bg-surface p-5">
            <div className="text-[13px] text-ink">{t('review.masteryAdvance')}</div>
            <p className="mt-1 text-[11px] text-sub">{t('review.masteryRule')}</p>
            <div className="mt-4 space-y-3">
              {results.map((r, i) => (
                <div key={`${r.entryId}-${i}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-canvas px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{r.title || `#${r.entryId}`}</span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className={`rounded px-2 py-0.5 ${r.result === '掌握' ? 'bg-successBg text-success' : r.result === '模糊' ? 'bg-upload text-primaryDark' : r.result === '跳过' ? 'bg-muted text-sub' : 'bg-tagPink text-primaryDark'}`}>
                      {r.result}
                    </span>
                    <span className="text-sub">→</span>
                    <span className={`rounded px-2 py-0.5 ${r.masteryAfter === '已掌握' ? 'bg-successBg text-success' : 'bg-muted text-ink'}`}>{r.masteryAfter}</span>
                    {r.nextReview && <span className="text-sub">{t('review.nextAt', { date: r.nextReview })}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {advance.length > 0 && (
            <div className="mt-4 rounded-lg12 border border-success bg-successBg p-5">
              <div className="text-[13px] font-semibold text-success">{t('review.advancedTitle', { count: advance.length })}</div>
              <p className="mt-1 text-[12px] text-success">{t('review.advancedDesc')}</p>
            </div>
          )}
        </>
      )}

      {/* 剩余进度 */}
      <div className="mt-6 rounded-lg12 border border-line bg-surface p-5">
        <div className="flex items-center justify-between text-[12px] text-sub">
          <span>{t('review.progress')}</span>
          <span>{today.doneToday}/{today.todayCount}</span>
        </div>
        <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-3 rounded-full bg-primary transition-all" style={{ width: `${today.progress}%` }} />
        </div>
        {today.items.length > 0 && (
          <p className="mt-3 text-[12px] text-sub">{t('review.remainHint', { count: today.items.length })}</p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button
          onClick={() => { clearSession(); navigate('/student/review') }}
          className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas"
        >
          {t('review.backToQueue')}
        </button>
        <div className="flex gap-3">
          <button onClick={() => navigate('/student/review')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('review.adjustPlan')}</button>
          <button
            onClick={() => { clearSession(); navigate('/student/review/answer?entry=' + (today.items[0]?.entryId || '')) }}
            disabled={!today.items.length}
            className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-50"
          >
            {t('review.continueRound')}
          </button>
        </div>
      </div>
    </div>
  )
}
