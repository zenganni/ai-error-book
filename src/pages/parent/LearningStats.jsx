import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import ParentShell, { useParentChild } from './ParentShell'
import { EmptyState } from '../../components/common/States'

/**
 * 清单 104 家长端 · 学习统计查看（只读）
 * 错题总量 / 掌握率 / 学科分布 / 练习正确率 / 复习完成率 / 近 14 天趋势
 */
export default function LearningStats() {
  const { t } = useTranslation()
  const childId = useParentChild()
  const stats = useMemo(() => store.getChildLearningStats(childId), [childId])

  const maxEntries = Math.max(1, ...stats.trend.map((d) => d.entries))
  const maxMastered = Math.max(1, ...stats.trend.map((d) => d.mastered))
  const hasTrend = stats.trend.some((d) => d.entries || d.mastered)

  const cards = [
    { label: t('parentView.totalEntries'), value: stats.totalEntries, note: t('parentView.masteredNote', { count: stats.masteredCount }) },
    { label: t('parentView.masteredRate'), value: `${stats.masteredRate}%`, note: t('parentView.masteredNote', { count: stats.masteredCount }) },
    { label: t('parentView.practiceAccuracy'), value: stats.practice.accuracy, note: t('parentView.practiceNote', { count: stats.practice.total }) },
    { label: t('parentView.reviewCompletion'), value: stats.review.weekRateText, note: t('parentView.reviewNote', { done: stats.review.weekDone, total: stats.review.weekTotal }) },
  ]

  return (
    <ParentShell tab="stats">
      <h2 className="text-[18px] font-semibold text-ink">{t('parentView.statsTitle', { name: stats.name })}</h2>

      <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg12 border border-line bg-surface p-5">
            <div className="text-[12px] text-sub">{c.label}</div>
            <div className="mt-2 text-[22px] font-semibold text-ink">{c.value}</div>
            <div className="mt-1 text-[11px] text-sub">{c.note}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 学科分布 */}
        <div className="rounded-lg12 border border-line bg-surface p-5">
          <div className="text-[15px] font-semibold text-ink">{t('parentView.subjectTitle')}</div>
          {stats.subjects.length ? (
            <div className="mt-4 space-y-3">
              {stats.subjects.map((s) => (
                <div key={s.subject}>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-ink">{t('parentView.subjectRow', { subject: s.subject, total: s.total, mastered: s.mastered })}</span>
                    <span className="text-sub">{s.rate}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${s.rate}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-[12px] text-sub">{t('parentView.subjectEmpty')}</p>}
        </div>

        {/* 待巩固知识点 */}
        <div className="rounded-lg12 border border-line bg-surface p-5">
          <div className="text-[15px] font-semibold text-ink">{t('parentView.weakTitle')}</div>
          {stats.weakTopics.length ? (
            <div className="mt-4 space-y-2">
              {stats.weakTopics.slice(0, 6).map((w) => (
                <div key={w.topic} className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 text-[12px]">
                  <span className="text-ink">{w.topic}</span>
                  <span className="text-sub">{t('parentView.weakNote', { count: w.wrong })}</span>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-[12px] text-sub">{t('parentView.weakEmpty')}</p>}
        </div>
      </div>

      {/* 近 14 天趋势 */}
      <div className="mt-6 rounded-lg12 border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[15px] font-semibold text-ink">{t('parentView.trendTitle')}</div>
          <div className="flex items-center gap-4 text-[11px] text-sub">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />{t('parentView.trendEntries')}</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primaryDark/40" />{t('parentView.trendMastered')}</span>
          </div>
        </div>
        {hasTrend ? (
          <div className="mt-6 flex h-40 items-end justify-between gap-1.5 md:gap-2">
            {stats.trend.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-32 w-full items-end justify-center gap-1">
                  <div className="w-1/2 rounded-t bg-primary" style={{ height: `${(d.entries / maxEntries) * 100}%`, minHeight: d.entries ? 4 : 0 }} title={`${t('parentView.trendEntries')}: ${d.entries}`} />
                  <div className="w-1/2 rounded-t bg-primaryDark/40" style={{ height: `${(d.mastered / maxMastered) * 100}%`, minHeight: d.mastered ? 4 : 0 }} title={`${t('parentView.trendMastered')}: ${d.mastered}`} />
                </div>
                <span className="text-[9px] text-sub">{String(d.date).slice(5)}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon="📈" title={t('parentView.trendEmpty')} />
        )}
      </div>
    </ParentShell>
  )
}
