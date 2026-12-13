import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useRole } from '../../context/RoleContext'
import { EmptyState } from '../../components/common/States'

/**
 * D44 作业批改结果（清单 77「作业列表同时作为查看成绩入口」的结果页）
 * 数据来自 store.submissions：成绩、评语、逐题批注均为只读展示。
 */
export default function AssignmentResult() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams()
  const { user } = useRole()

  const row = useMemo(
    () => store.getStudentAssignments(user?.id).find((a) => a.id === Number(id)),
    [id, user?.id]
  )
  // E97 列表只带成绩摘要；评语与逐题批注来自 E102 详情
  const [detail, setDetail] = useState(null)
  useEffect(() => {
    let alive = true
    if (!row) return undefined
    setDetail(null)
    store.getAssignmentResult(row.id)
      .then((r) => { if (alive) setDetail(r) })
      .catch(() => {})
    return () => { alive = false }
  }, [row?.id])
  const sub = detail?.submission || row?.submission

  if (!sub) {
    return (
      <EmptyState
        icon="📄"
        title={t('homework.emptyResult')}
        desc={t('homework.emptyResultDesc')}
        action={t('homework.backToList')}
        onAction={() => navigate('/student/assignment')}
      />
    )
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('homework.resultTitle')}</h1>
      <p className="mt-3 text-[12px] text-sub">
        {t('homework.resultSubtitle', { title: row.title, score: sub.score ?? t('homework.pendingGrading') })}
      </p>

      <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <div className="text-[15px] font-semibold text-ink">{t('homework.teacherComment')}</div>
          <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${sub.status === '已批改' ? 'bg-successBg text-success' : 'bg-muted text-primaryDark'}`}>
            {t(sub.status === '已批改' ? 'homework.statusGraded' : 'homework.statusSubmitted')}
          </span>
        </div>
        <p className="mt-3 text-[14px] text-ink">{sub.comment || t('homework.emptyResultDesc')}</p>
        <p className="mt-2 text-[12px] text-sub">{t('homework.submittedAt', { time: sub.submittedAt })}</p>
      </div>

      {sub.items?.length > 0 && (
        <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
          <div className="text-[15px] font-semibold text-ink">{t('homework.itemsTitle')}</div>
          <div className="mt-4 space-y-4">
            {sub.items.map((it) => {
              const right = it.verdict ? it.verdict === 'CORRECT' : (it.result === '正确' || it.result === '掌握')
              return (
              <div key={it.no} className="rounded-lg bg-canvas p-4">
                <div className="text-[14px] text-ink">{it.question || `第 ${it.no} 题`}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className={`rounded-md px-2 py-0.5 text-[11px] ${right ? 'bg-successBg text-success' : 'bg-tagPink text-primaryDark'}`}>
                    {t(right ? 'homework.itemRight' : 'homework.itemWrong')}
                  </span>
                  {it.score != null && <span className="text-[11px] text-sub">{t('homework.itemScore', { score: it.score })}</span>}
                  <span className="text-[12px] text-sub">{it.note}</span>
                </div>
              </div>
              )
            })}
          </div>
        </div>
      )}

      {(sub.images || []).length > 0 && (
        <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
          <div className="text-[15px] font-semibold text-ink">{t('homework.imageCount', { count: sub.images.length })}</div>
          <div className="mt-4 flex flex-wrap gap-3">
            {sub.images.map((img, i) => (
              <div key={i} className="w-[132px] rounded-lg border border-line bg-canvas p-2">
                {img.url ? (
                  <img src={img.url} alt={img.name} className="h-[96px] w-full rounded object-cover" />
                ) : (
                  <div className="flex h-[96px] items-center justify-center rounded bg-muted text-[11px] text-sub">{t('homework.readonly')}</div>
                )}
                <div className="mt-1 truncate text-[11px] text-sub" title={img.name}>{img.name}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student/assignment')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('homework.backToList')}</button>
        <button onClick={() => navigate('/student/similar')} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('nav.similar')}</button>
      </div>
    </div>
  )
}
