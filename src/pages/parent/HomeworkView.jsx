import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import ParentShell, { useParentChild } from './ParentShell'
import { EmptyState } from '../../components/common/States'

/**
 * 清单 106 家长端 · 作业情况查看（只读）
 * 作业列表 / 提交状态 / 成绩与评语 / 迟交与缺交记录 / 按科目筛选 / 展开查看作答详情
 */
const STATUS_STYLES = {
  待提交: 'bg-tagPink text-primaryDark',
  已提交: 'bg-muted text-primaryDark',
  已批改: 'bg-successBg text-success',
  迟交: 'bg-red-50 text-red-500',
}

const STATUS_LABEL_KEY = {
  待提交: 'homework.statusPending',
  已提交: 'homework.statusSubmitted',
  已批改: 'homework.statusGraded',
  迟交: 'homework.statusLate',
}

export default function HomeworkView() {
  const { t } = useTranslation()
  const childId = useParentChild()
  const [subject, setSubject] = useState('全部')
  const [openId, setOpenId] = useState(null)

  // 孩子名取家长绑定行（E110/G-14：家长快照里没有 state.users，getUserById 永远是空）
  const childName = store.getParentChild(childId)?.childName || ''
  const data = useMemo(() => store.getChildHomework(childId, subject), [childId, subject])
  const lateRows = useMemo(() => store.getChildHomework(childId, '全部').rows.filter((r) => r.late || r.missing), [childId])

  const chips = [
    t('parentView.summaryTotal', { count: data.summary.total }),
    t('parentView.summarySubmitted', { count: data.summary.submitted }),
    t('parentView.summaryGraded', { count: data.summary.graded }),
    t('parentView.summaryLate', { count: data.summary.late }),
  ]
  if (data.summary.avgScore != null) chips.push(t('parentView.summaryAvg', { score: data.summary.avgScore }))

  return (
    <ParentShell tab="homework">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-[18px] font-semibold text-ink">{t('parentView.homeworkTitle', { name: childName })}</h2>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-sub">
          {chips.map((c) => <span key={c} className="rounded-md bg-muted px-2.5 py-1 text-primaryDark">{c}</span>)}
        </div>
      </div>

      {/* 科目筛选 */}
      <div className="mt-5 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-sub">{t('parentView.homeworkFilter')}</span>
        {['全部', ...data.subjects].map((s) => (
          <button
            key={s}
            onClick={() => { setSubject(s); setOpenId(null) }}
            className={`h-8 rounded-lg px-3 text-[12px] transition-colors ${
              subject === s ? 'bg-primary text-white' : 'border border-line bg-surface text-ink hover:bg-canvas'
            }`}
          >
            {s === '全部' ? t('common.all') : s}
          </button>
        ))}
      </div>

      {data.rows.length === 0 ? (
        <EmptyState icon="📝" title={t('parentView.homeworkEmpty')} desc={t('parentView.homeworkEmptyDesc')} />
      ) : (
        <div className="mt-5 flex flex-col gap-3">
          {data.rows.map((a) => {
            const open = openId === a.id
            const sub = a.submission
            return (
              <div key={a.id} className={`rounded-lg12 border bg-surface ${open ? 'border-primary/50' : 'border-line'}`}>
                <button
                  onClick={() => setOpenId(open ? null : a.id)}
                  className="flex w-full flex-col gap-3 p-5 text-left sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-primaryDark">{a.subject}</span>
                      <span className="text-[14px] font-semibold text-ink">{a.title}</span>
                    </div>
                    <div className="mt-1.5 text-[12px] text-sub">
                      {a.teacher} · {t('homework.deadline', { time: a.deadlineText })}
                      {sub ? ` · ${t('parentView.detailSubmitted', { time: sub.submittedAt })}` : ` · ${t('parentView.detailNotSubmitted')}`}
                    </div>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-3">
                    {sub?.score != null && <span className="text-[13px] font-semibold text-primaryDark">{t('parentView.scoreText', { score: sub.score })}</span>}
                    <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${STATUS_STYLES[a.status]}`}>{t(STATUS_LABEL_KEY[a.status])}</span>
                    <span className="text-[12px] text-sub">{open ? '▲' : '▼'}</span>
                  </div>
                </button>

                {open && (
                  <div className="border-t border-line px-5 py-4">
                    <div className="text-[12px] font-semibold text-ink">{t('parentView.detailTitle')}</div>
                    <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div>
                        <div className="text-[11px] text-sub">{t('parentView.detailContent')}</div>
                        {sub?.text ? (
                          <p className="mt-1.5 whitespace-pre-wrap rounded-lg bg-canvas px-3 py-2 text-[12px] text-ink">{sub.text}</p>
                        ) : (
                          <p className="mt-1.5 text-[12px] text-sub">{t('parentView.detailNoText')}</p>
                        )}
                      </div>
                      <div>
                        <div className="text-[11px] text-sub">{t('parentView.detailImages', { count: sub?.images?.length || 0 })}</div>
                        {sub?.images?.length ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {sub.images.map((img, i) => (
                              <div key={i} className="h-16 w-16 overflow-hidden rounded-lg border border-line bg-canvas">
                                {img.url ? (
                                  <img src={img.url} alt={img.name || ''} className="h-full w-full object-cover" />
                                ) : (
                                  <div className="flex h-full w-full flex-col items-center justify-center text-[10px] text-sub">
                                    <span className="text-[16px]">🖼</span>
                                    <span>{img.size || '—'}</span>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[12px] text-sub">—</p>
                        )}
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="text-[11px] text-sub">{t('parentView.colComment')}</div>
                      <p className="mt-1.5 text-[12px] text-ink">{sub?.comment || t('parentView.noComment')}</p>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* 迟交与缺交记录 */}
      <div className="mt-7 rounded-lg12 border border-line bg-surface p-5">
        <div className="text-[15px] font-semibold text-ink">{t('parentView.lateTitle')}</div>
        {lateRows.length ? (
          <div className="mt-4 space-y-2.5">
            {lateRows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-[12px]">
                <span className="text-ink">{t('parentView.lateRow', { title: r.title, time: r.deadlineText })}</span>
                <span className="text-red-500">
                  {r.missing
                    ? t('parentView.lateMissing')
                    : t('parentView.lateSubmitted', { time: r.submission?.submittedAt || '—' })}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-[12px] text-sub">{t('homework.empty')}</p>
        )}
      </div>
    </ParentShell>
  )
}
