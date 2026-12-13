import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'
import { startSession } from '../../utils/reviewSession'

/**
 * D28 今日复习队列 / 复习计划
 * - 今日到期与逾期题目队列，进度条 (X/N)（E37）
 * - 复习计划视图：按轮次与间隔展示（1-2-4-8-15-30 天）
 * - 支持手动调整某题的轮次与下次复习日期（E38 手动分支）
 */
const INTERVALS = store.reviewIntervals

export default function ReviewQueue() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()

  const [version, setVersion] = useState(0)
  const [tab, setTab] = useState('today') // today | plan
  const [adjusting, setAdjusting] = useState(null)
  const [round, setRound] = useState(1)
  const [date, setDate] = useState('')
  const [saving, setSaving] = useState(false)

  const today = useMemo(() => store.getTodayReview(), [version])
  const plan = useMemo(() => store.getReviewPlan(), [version])
  const refresh = () => setVersion((v) => v + 1)

  const beginReview = () => {
    if (!today.items.length) {
      toast.info(t('review.emptyQueue'))
      return
    }
    startSession(today.items)
    navigate(`/student/review/answer?entry=${today.items[0].entryId}`)
  }

  const openAdjust = (item) => {
    setAdjusting(item)
    setRound(item.round)
    setDate(item.dueDate)
  }

  const saveAdjust = async () => {
    setSaving(true)
    try {
      await store.adjustReview(adjusting.entryId, { round, nextReview: date })
      toast.success(t('review.planAdjusted'))
      setAdjusting(null)
      refresh()
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setSaving(false)
    }
  }

  const overdueList = plan.filter((p) => p.overdue)
  const upcomingList = plan.filter((p) => !p.overdue && !p.dueToday)

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('review.queueTitle')}</h1>
          <p className="mt-3 text-[12px] text-sub">
            {t('review.queueSubtitle', { today: today.todayCount, done: today.doneToday })}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={beginReview} disabled={!today.items.length} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-50">
            {t('review.startReview')}
          </button>
        </div>
      </div>

      {/* 概览 */}
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: t('review.dueToday'), value: today.items.length },
          { label: t('review.overdue'), value: today.overdue, warn: today.overdue > 0 },
          { label: t('review.upcoming'), value: today.upcoming },
          { label: t('review.progress'), value: `${today.progress}%` },
        ].map((c) => (
          <div key={c.label} className="rounded-lg12 border border-line bg-surface p-5">
            <div className="text-[12px] text-sub">{c.label}</div>
            <div className={`mt-2 text-[22px] font-semibold ${c.warn ? 'text-red-500' : 'text-ink'}`}>{c.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-lg12 border border-line bg-surface p-5">
        <div className="flex items-center justify-between text-[12px] text-sub">
          <span>{t('review.progress')}</span>
          <span>{today.doneToday}/{today.todayCount}</span>
        </div>
        <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-3 rounded-full bg-primary transition-all" style={{ width: `${today.progress}%` }} />
        </div>
      </div>

      {/* 切换 */}
      <div className="mt-5 inline-flex rounded-lg border border-line bg-surface p-0.5">
        {[
          { key: 'today', label: t('review.queueTitle') },
          { key: 'plan', label: t('review.planTitle') },
        ].map((m) => (
          <button
            key={m.key}
            onClick={() => setTab(m.key)}
            className={`h-8 rounded-md px-3 text-[12px] ${tab === m.key ? 'bg-upload text-primaryDark' : 'text-sub hover:text-ink'}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {tab === 'today' ? (
        today.items.length === 0 ? (
          <EmptyState icon="🎉" title={t('review.emptyQueue')} desc={t('review.emptyQueueDesc')} action={t('nav.workbench')} onAction={() => navigate('/student')} />
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            {today.items.map((it) => (
              <div key={it.entryId} className="flex flex-col rounded-lg12 border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-ink">{it.title}</span>
                    {it.overdue && <span className="rounded bg-tagPink px-1.5 text-[11px] text-primaryDark">{t('review.overdueDays', { days: it.overdueDays })}</span>}
                  </div>
                  <div className="mt-2 text-[12px] text-sub">
                    {it.topic} · {t('review.roundShort', { round: it.round, interval: INTERVALS[Math.min(it.round - 1, INTERVALS.length - 1)] })} · {it.mastery}
                  </div>
                </div>
                <div className="mt-3 flex gap-2 sm:mt-0">
                  <button
                    onClick={() => { startSession(today.items); navigate(`/student/review/answer?entry=${it.entryId}`) }}
                    className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90"
                  >
                    {t('review.startReview')}
                  </button>
                  <button onClick={() => openAdjust(it)} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">
                    {t('review.adjustPlan')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="mt-4 space-y-6">
          {/* 手动调整面板 */}
          {adjusting && (
            <div className="rounded-lg12 border border-primary bg-upload p-5">
              <div className="text-[13px] font-semibold text-ink">{t('review.adjustPlan')}：{adjusting.title}</div>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-[12px] text-sub">{t('review.roundLabel')}</label>
                  <select value={round} onChange={(e) => setRound(Number(e.target.value))} className="mt-2 h-[38px] w-full rounded-md border border-line bg-surface px-3 text-[13px]">
                    {INTERVALS.map((d, i) => (
                      <option key={d} value={i + 1}>{t('review.roundOption', { round: i + 1, interval: d })}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[12px] text-sub">{t('review.nextDate')}</label>
                  <input type="date" value={String(date).replace(/\./g, '-')} onChange={(e) => setDate(e.target.value.replace(/-/g, '.'))} className="mt-2 h-[38px] w-full rounded-md border border-line bg-surface px-3 text-[13px]" />
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <button onClick={saveAdjust} disabled={saving} className="h-9 rounded-lg bg-primary px-4 text-[12px] text-white hover:opacity-90 disabled:opacity-50">{t('common.save')}</button>
                <button onClick={() => setAdjusting(null)} className="h-9 rounded-lg border border-line bg-surface px-4 text-[12px] text-ink hover:bg-canvas">{t('common.cancel')}</button>
              </div>
            </div>
          )}

          {[
            { key: 'overdue', label: t('review.overdue'), rows: overdueList },
            { key: 'today', label: t('review.dueToday'), rows: plan.filter((p) => p.dueToday) },
            { key: 'upcoming', label: t('review.upcoming'), rows: upcomingList },
          ].map((group) => (
            <div key={group.key}>
              <div className="text-[13px] text-ink">{group.label} · {group.rows.length}</div>
              {group.rows.length === 0 ? (
                <div className="mt-2 text-[12px] text-sub">{t('practice.noData')}</div>
              ) : (
                <div className="mt-3 flex flex-col gap-2">
                  {group.rows.map((it) => (
                    <div key={it.entryId} className="flex flex-col rounded-lg border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="truncate text-[14px] text-ink">{it.title}</div>
                        <div className="mt-1 text-[12px] text-sub">
                          {t('review.roundShort', { round: it.round, interval: INTERVALS[Math.min(it.round - 1, INTERVALS.length - 1)] })} · {t('review.dueAt', { date: it.dueDate })} · {it.mastery}
                        </div>
                      </div>
                      <button onClick={() => openAdjust(it)} className="mt-3 h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas sm:mt-0">
                        {t('review.adjustPlan')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.backToWorkbench')}</button>
        <button onClick={beginReview} disabled={!today.items.length} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-50">{t('review.startReview')}</button>
      </div>
    </div>
  )
}
