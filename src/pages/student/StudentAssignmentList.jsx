import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useRole } from '../../context/RoleContext'
import { EmptyState } from '../../components/common/States'

/**
 * D42 学生作业列表（清单 77）
 * - 学生视角汇总所在班级的作业，状态四档：待提交 / 已提交 / 已批改 / 迟交
 * - 按截止时间倒序，未提交与超期未交高亮提醒
 * - 已批改作业直接显示成绩与评语，并可进入批改结果页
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

function deadlineText(row, t) {
  if (row.past) return t('homework.pastDays', { days: Math.abs(row.daysLeft || 0) })
  if (row.daysLeft === 0 || row.daysLeft === 1) return t('homework.leftToday')
  return t('homework.leftDays', { days: row.daysLeft })
}

export default function StudentAssignmentList() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useRole()

  const classes = useMemo(() => store.getClassesForStudent(user?.id), [user?.id])
  const rows = useMemo(() => store.getStudentAssignments(user?.id), [user?.id])
  const pendingCount = rows.filter((r) => !r.submission).length

  const openSubmit = (id) => navigate(`/student/assignment/${id}/submit`)
  const openResult = (id) => navigate(`/student/assignment/${id}/result`)

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('homework.listTitle')}</h1>
      <p className="mt-3 text-[12px] text-sub">
        {classes.length
          ? classes.map((c) => t('homework.classInfo', { className: c.name, teacher: c.teacher })).join(' · ')
          : t('homework.emptyDesc')}
      </p>
      <p className="mt-2 text-[12px] text-sub">{t('homework.listSubtitle', { count: rows.length, pending: pendingCount })}</p>

      {pendingCount > 0 && (
        <div className="mt-5 flex items-center gap-2 rounded-lg12 border border-primary/40 bg-upload px-4 py-3 text-[12px] text-primaryDark">
          <span className="text-[14px]">●</span>
          <span>{rows.filter((r) => r.missing).length ? t('homework.missingHighlight') : t('homework.pendingHighlight')}</span>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon="📚"
          title={t('homework.empty')}
          desc={t('homework.emptyDesc')}
          action={t('nav.workbench')}
          onAction={() => navigate('/student')}
        />
      ) : (
        <div className="mt-6 flex flex-col gap-4">
          {rows.map((a) => (
            <div
              key={a.id}
              className={`flex flex-col rounded-lg12 border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between ${
                a.status === '待提交' || a.missing || a.late ? 'border-primary/50' : 'border-line'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-primaryDark">{a.subject}</span>
                  <span className="text-[15px] font-semibold text-ink">{a.title}</span>
                </div>
                <div className="mt-2 text-[12px] text-sub">
                  {a.teacher} · {t('homework.deadline', { time: a.deadlineText })} · {deadlineText(a, t)}
                </div>
                <div className="mt-1 text-[12px] text-sub">
                  {a.submission
                    ? `${t('homework.submittedAt', { time: a.submission.submittedAt })}${a.submission.score != null ? ` · ${t('homework.score', { score: a.submission.score })}` : ` · ${t('homework.pendingGrading')}`}`
                    : t('homework.notSubmitted')}
                </div>
                {a.submission?.comment && (
                  <div className="mt-1 text-[12px] text-primaryDark">{t('homework.commentPreview', { comment: a.submission.comment })}</div>
                )}
              </div>

              <div className="mt-3 flex flex-shrink-0 flex-wrap items-center gap-3 sm:mt-0">
                <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${STATUS_STYLES[a.status]}`}>{t(STATUS_LABEL_KEY[a.status])}</span>
                {a.status === '已批改' ? (
                  <button onClick={() => openResult(a.id)} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('homework.viewResult')}</button>
                ) : a.editable ? (
                  <button onClick={() => openSubmit(a.id)} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">
                    {a.submission ? t('homework.resubmit') : t('homework.submit')}
                  </button>
                ) : (
                  <button onClick={() => openSubmit(a.id)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.more')}</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
