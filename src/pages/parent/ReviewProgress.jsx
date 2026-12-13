import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import ParentShell, { useParentChild } from './ParentShell'

/**
 * 清单 105 家长端 · 复习进度查看（只读）
 * 复习日历 / 今日待复习 / 本周完成率 / 滞后复习 / 按知识点薄弱项
 */
export default function ReviewProgress() {
  const { t } = useTranslation()
  const childId = useParentChild()
  const data = useMemo(() => store.getChildReviewProgress(childId), [childId])
  const weekdays = t('parentView.weekday').split(',')
  const maxDue = Math.max(1, ...data.cells.map((c) => c.due))

  const cards = [
    { label: t('parentView.dueToday'), value: data.dueToday, note: t('parentView.dueTodayNote', { count: data.dueToday }), danger: false },
    { label: t('parentView.lagging'), value: data.overdue, note: data.overdue ? t('parentView.laggingNote', { count: data.overdue }) : t('parentView.laggingNone'), danger: data.overdue > 0 },
    { label: t('parentView.weekDone'), value: data.weekDue ? `${Math.round((data.weekDone / data.weekDue) * 100)}%` : '—', note: t('parentView.weekDoneNote', { done: data.weekDone, total: data.weekDue }) },
    { label: t('parentView.upcoming'), value: data.upcomingCount, note: t('parentView.upcomingNote', { count: data.upcomingCount, days: data.upcomingDays }) },
  ]

  return (
    <ParentShell tab="review">
      <h2 className="text-[18px] font-semibold text-ink">{t('parentView.reviewTitle', { name: data.snapshot.name })}</h2>

      <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg12 border border-line bg-surface p-5">
            <div className="text-[12px] text-sub">{c.label}</div>
            <div className={`mt-2 text-[22px] font-semibold ${c.danger ? 'text-red-500' : 'text-ink'}`}>{c.value}</div>
            <div className="mt-1 text-[11px] text-sub">{c.note}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
        {/* 复习日历 */}
        <div className="rounded-lg12 border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[15px] font-semibold text-ink">{t('parentView.calendarTitle')}</div>
            <div className="text-[12px] text-sub">{t('parentView.monthLabel', { year: data.year, month: data.monthNumber })}</div>
          </div>
          <div className="mt-3 flex items-center gap-4 text-[11px] text-sub">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />{t('parentView.calendarLegendDue')}</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-success" />{t('parentView.calendarLegendDone')}</span>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px] text-sub">
            {weekdays.map((w, i) => <div key={i} className="py-1">{w}</div>)}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {Array.from({ length: data.firstWeekday }).map((_, i) => <div key={`pad-${i}`} />)}
            {data.cells.map((c) => (
              <div
                key={c.date}
                title={`${c.date} · ${t('parentView.calendarLegendDue')} ${c.due} / ${t('parentView.calendarLegendDone')} ${c.done}`}
                className={`flex h-12 flex-col items-center justify-center rounded-lg border text-[11px] ${
                  c.isToday ? 'border-primary bg-upload' : 'border-line bg-canvas'
                }`}
              >
                <span className={c.isToday ? 'font-semibold text-primaryDark' : 'text-sub'}>{c.day}</span>
                {c.due > 0 && (
                  <span
                    className="mt-1 rounded-sm bg-primary"
                    style={{ height: 4, width: `${Math.max(18, (c.due / maxDue) * 46)}%` }}
                  />
                )}
                {c.done > 0 && (
                  <span
                    className="mt-0.5 rounded-sm bg-success"
                    style={{ height: 4, width: `${Math.max(18, (c.done / maxDue) * 46)}%` }}
                  />
                )}
              </div>
            ))}
          </div>
          {!data.cells.some((c) => c.due || c.done) && (
            <p className="mt-4 text-[12px] text-sub">{t('parentView.calendarEmpty')}</p>
          )}
        </div>

        {/* 按知识点的薄弱项 */}
        <div className="rounded-lg12 border border-line bg-surface p-5">
          <div className="text-[15px] font-semibold text-ink">{t('parentView.weakByTopicTitle')}</div>
          {data.weakTopics.length ? (
            <div className="mt-4 space-y-3">
              {data.weakTopics.map((w) => (
                <div key={w.topic}>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-ink">{w.topic}</span>
                    <span className="text-sub">{t('parentView.weakNote', { count: w.wrong })}</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${w.rate || 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-[12px] text-sub">{t('parentView.weakEmpty')}</p>}
        </div>
      </div>
    </ParentShell>
  )
}
