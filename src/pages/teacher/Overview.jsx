import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useRole } from '../../context/RoleContext'
import StatsCard from '../../components/common/StatsCard'
import { EmptyState } from '../../components/common/States'

/** 提交记录状态 → 文案（批改动作属清单 80/81，此处只读展示） */
const SUBMISSION_STATUS_KEY = {
  待批改: 'homework.pendingGrading',
  已批改: 'homework.statusGraded',
}

/**
 * 教师端 · 教学概览（清单 79）
 * 数据全部来自 store：班级错题总量、学生掌握率排名、作业提交率、薄弱知识点 Top5，
 * 并支持按学生维度钻取个人详情。
 */
export default function Overview() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useRole()

  const classes = useMemo(() => store.getClasses(), [])
  const [classId, setClassId] = useState(classes[0]?.id)
  const [drillId, setDrillId] = useState(null)

  const stats = useMemo(() => (classId ? store.getTeachingStats(classId) : store.getTeachingStats()), [classId])
  const drill = useMemo(() => (drillId ? store.getStudentTeachingDetail(drillId) : null), [drillId])

  if (!stats.class) {
    return (
      <EmptyState
        icon="🏫"
        title={t('teaching.noClass')}
        desc={t('teaching.noClassDesc')}
        action={t('nav.classMembers')}
        onAction={() => navigate('/teacher/class')}
      />
    )
  }

  const cards = [
    { label: t('teaching.cardClasses'), value: String(stats.classCount), note: t('teaching.classNote'), highlight: false },
    { label: t('teaching.cardStudents'), value: String(stats.studentCount), note: t('teaching.studentsNote', { count: stats.studentCount }), highlight: true },
    { label: t('teaching.cardEntries'), value: String(stats.totalEntries), note: t('teaching.entriesNote', { count: stats.totalEntries - stats.masteredCount }), highlight: false },
    { label: t('teaching.cardMastery'), value: `${stats.masteredRate}%`, note: t('teaching.masteryNote'), highlight: false },
    { label: t('teaching.cardPending'), value: String(stats.pendingGrading), note: t('teaching.pendingNote', { count: stats.pendingGrading }), highlight: false },
    { label: t('teaching.cardSubmission'), value: `${stats.submissionRate}%`, note: t('teaching.submissionNote', { count: stats.assignments.length }), highlight: false },
  ]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('teaching.title')}</h1>
          <p className="mt-3 text-[12px] text-sub">
            {t('teaching.subtitle', { name: user?.name || stats.class.teacher, className: stats.class.name })}
          </p>
        </div>
        {classes.length > 1 && (
          <label className="flex items-center gap-2 text-[12px] text-sub">
            {t('teaching.selectClass')}
            <select
              value={classId || ''}
              onChange={(e) => { setClassId(Number(e.target.value)); setDrillId(null) }}
              className="h-9 rounded-lg border border-line bg-surface px-3 text-[13px] text-ink outline-none focus:border-primary"
            >
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-5 xl:grid-cols-6">
        {cards.map((c) => <StatsCard key={c.label} {...c} />)}
      </div>

      {/* 按学生钻取详情 */}
      {drill ? (
        <div className="mt-8 rounded-lg12 border border-line bg-surface p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[18px] font-semibold text-ink">{t('teaching.drillTitle', { name: drill.name })}</h2>
            <button onClick={() => setDrillId(null)} className="h-9 rounded-lg border border-line bg-surface px-4 text-[12px] text-ink hover:bg-canvas">{t('teaching.drillBack')}</button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg bg-canvas p-4">
              <div className="text-[12px] text-sub">{t('teaching.colMastery')}</div>
              <div className="mt-1 text-[20px] font-semibold text-ink">{drill.masteredRate}%</div>
              <p className="mt-1 text-[11px] text-sub">{t('teaching.drillEntries', { total: drill.totalEntries, mastered: drill.masteredCount })}</p>
            </div>
            <div className="rounded-lg bg-canvas p-4">
              <div className="text-[12px] text-sub">{t('teaching.colPractice')}</div>
              <div className="mt-1 text-[20px] font-semibold text-ink">{drill.practice.accuracy}</div>
              <p className="mt-1 text-[11px] text-sub">{drill.practice.total ? t('teaching.drillPractice', { total: drill.practice.total, accuracy: drill.practice.accuracy }) : t('teaching.drillNoPractice')}</p>
            </div>
            <div className="rounded-lg bg-canvas p-4">
              <div className="text-[12px] text-sub">{t('teaching.colReview')}</div>
              <div className="mt-1 text-[20px] font-semibold text-ink">{drill.review.weekRateText}</div>
              <p className="mt-1 text-[11px] text-sub">{t('teaching.drillReview', { done: drill.review.weekDone, total: drill.review.weekTotal })}</p>
              {drill.review.overdue > 0 && <p className="text-[11px] text-red-500">{t('teaching.drillOverdue', { count: drill.review.overdue })}</p>}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <div className="text-[13px] font-semibold text-ink">{t('teaching.drillWeak')}</div>
              {drill.weakTopics.length ? (
                <div className="mt-3 space-y-2">
                  {drill.weakTopics.slice(0, 5).map((w) => (
                    <div key={w.topic} className="flex items-center justify-between text-[12px]">
                      <span className="text-ink">{w.topic}</span>
                      <span className="text-sub">{t('teaching.weakWrong', { wrong: w.wrong })}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-3 text-[12px] text-sub">{t('teaching.drillNoWeak')}</p>}
            </div>
            <div>
              <div className="text-[13px] font-semibold text-ink">{t('parentView.tabHomework')}</div>
              {drill.submissions.length ? (
                <>
                  <p className="mt-2 text-[12px] text-sub">
                    {t('teaching.drillHomework', { submitted: drill.submittedCount, total: stats.assignments.length, score: drill.avgScore ?? '—' })}
                    {drill.lateCount > 0 && ` · ${t('teaching.drillLate', { count: drill.lateCount })}`}
                  </p>
                  <div className="mt-3 space-y-2">
                    {drill.submissions.slice(0, 5).map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded-lg bg-canvas px-3 py-2 text-[12px]">
                        <span className="truncate text-ink">{s.assignmentTitle}</span>
                        <span className="ml-2 flex-shrink-0 text-sub">
                          {s.status === '已批改' ? t('homework.itemScore', { score: s.score }) : t(SUBMISSION_STATUS_KEY[s.status])}
                          {s.late ? ` · ${t('homework.statusLate')}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : <p className="mt-3 text-[12px] text-sub">{t('teaching.drillNoHomework')}</p>}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
          {/* 掌握率排名 */}
          <div className="rounded-lg12 border border-line bg-surface p-5">
            <h2 className="text-[15px] font-semibold text-ink">{t('teaching.rankingTitle')}</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[12px]">
                <thead className="text-sub">
                  <tr>
                    {[t('teaching.colRank'), t('teaching.colStudent'), t('teaching.colEntries'), t('teaching.colMastery'), t('teaching.colPractice'), t('teaching.colReview'), t('teaching.colAction')].map((h, i) => (
                      <th key={i} className="border-b border-line py-2 pr-3 font-normal">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stats.ranking.map((s, i) => (
                    <tr key={s.studentId} className="border-b border-line">
                      <td className="py-2 pr-3 text-sub">{i + 1}</td>
                      <td className="py-2 pr-3 text-ink">
                        {s.name}
                        {s.status === '停用' && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] text-sub">{t('teaching.disabledAccount')}</span>}
                      </td>
                      <td className="py-2 pr-3 text-sub">{s.totalEntries}</td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="w-10 text-ink">{s.masteredRate}%</span>
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${s.masteredRate}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-sub">{s.practice.total ? s.practice.accuracy : t('practice.noData')}</td>
                      <td className="py-2 pr-3 text-sub">{s.review.weekDone}/{s.review.weekTotal}</td>
                      <td className="py-2">
                        <button onClick={() => setDrillId(s.studentId)} className="text-[12px] text-primaryDark hover:underline">{t('teaching.drill')}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 薄弱知识点 Top5 */}
          <div className="rounded-lg12 border border-line bg-surface p-5">
            <h2 className="text-[15px] font-semibold text-ink">{t('teaching.weakTopicsTitle')}</h2>
            {stats.weakTopics.length ? (
              <div className="mt-4 space-y-3">
                {stats.weakTopics.map((w) => (
                  <div key={w.topic}>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-ink">{w.topic}</span>
                      <span className="text-sub">{t('teaching.weakWrong', { wrong: w.wrong })}</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${w.rate}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="mt-4 text-[12px] text-sub">{t('teaching.weakEmpty')}</p>}
          </div>
        </div>
      )}

      {/* 作业提交进度 */}
      <div className="mt-6 rounded-lg12 border border-line bg-surface p-5">
        <h2 className="text-[15px] font-semibold text-ink">{t('teaching.progressTitle')}</h2>
        {stats.assignments.length ? (
          <div className="mt-4 space-y-4">
            {stats.assignments.map((a) => (
              <div key={a.id}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="text-ink">
                    <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[11px] text-primaryDark">{a.subject}</span>
                    {a.title}
                  </span>
                  <span className="text-sub">
                    {t('teaching.progressSubmitted', { submitted: a.stats.submitted, total: a.stats.total })}
                    {' · '}{t('teaching.deadline', { time: `${a.deadline} ${a.deadlineTime || ''}` })}
                    {' · '}{t('teaching.progressPending', { count: a.stats.pending })}
                    {' · '}{t('teaching.progressUnsubmitted', { count: a.stats.unsubmitted })}
                    {a.stats.late > 0 && ` · ${t('teaching.progressLate', { count: a.stats.late })}`}
                    {a.stats.avgScore != null && ` · ${t('teaching.progressAvg', { score: a.stats.avgScore })}`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${a.stats.rate}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : <p className="mt-4 text-[12px] text-sub">{t('teaching.noAssignment')}</p>}
      </div>

      {/* 快捷入口 */}
      <h2 className="mt-8 text-[20px] font-semibold text-ink">{t('teaching.quickActions')}</h2>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { label: t('nav.classMembers'), desc: t('teaching.quickClass'), to: '/teacher/class', color: 'bg-upload text-primaryDark' },
          { label: t('nav.assignment'), desc: t('teaching.quickAssignment'), to: '/teacher/assignment', color: 'bg-muted text-ink' },
          { label: t('nav.submission'), desc: t('teaching.quickSubmission'), to: '/teacher/submission', color: 'bg-tagPink text-primaryDark' },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.to)}
            className="rounded-lg12 border border-line bg-surface p-5 text-left transition-colors hover:bg-canvas"
          >
            <div className={`inline-flex rounded-md px-2.5 py-1 text-[11px] ${item.color}`}>{item.label}</div>
            <div className="mt-3 text-[12px] text-sub">{item.desc}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
