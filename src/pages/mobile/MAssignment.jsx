import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'

/**
 * M09 我的班级与作业（移动端）
 * 与桌面 D42 同源：E95 学生作业视图（含提交与批改状态），按截止倒序。
 */
const STATUS_STYLE = {
  待提交: 'bg-tagPink text-primaryDark',
  已提交: 'bg-muted text-primaryDark',
  已批改: 'bg-successBg text-success',
  迟交: 'bg-red-50 text-red-500',
}

export default function MAssignment() {
  const navigate = useNavigate()
  const me = store.getMe()
  const rows = useMemo(() => store.getStudentAssignments(me?.id), [me?.id])
  const classes = useMemo(() => store.getClassesForStudent(me?.id), [me?.id])

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">我的班级与作业</h1>
      <p className="mt-1 text-[12px] text-sub">
        {classes.length ? classes.map((c) => `${c.name} · ${c.subject} · ${c.teacher}`).join(' / ') : '还没有加入班级'}
      </p>
      {rows.length === 0 ? (
        <p className="mt-8 text-center text-[12px] text-sub">班级里还没有布置作业。</p>
      ) : (
        <div className="mt-4 space-y-3">
          {rows.map((a) => (
            <div key={a.id} className="rounded-lg12 border border-line bg-surface p-4">
              <div className="text-[14px] font-semibold text-ink">{a.title}</div>
              <div className="mt-1 text-[11px] text-sub">截止：{a.deadlineText}{a.past ? ' · 已过期' : ''}</div>
              {a.submission?.score != null && (
                <div className="mt-1 text-[11px] text-primaryDark">成绩 {a.submission.score} · 查看老师的评语</div>
              )}
              <div className="mt-3 flex items-center justify-between">
                <span className={`flex h-[22px] items-center rounded-md px-2 text-[10px] ${STATUS_STYLE[a.status] || 'bg-muted text-sub'}`}>{a.status}</span>
                {a.status === '已批改' ? (
                  <button onClick={() => navigate(`/m/assignment/${a.id}/result`)} className="h-8 rounded-lg border border-line bg-surface px-4 text-[12px] text-ink">查看结果</button>
                ) : (
                  <button onClick={() => navigate(`/m/assignment/${a.id}/submit`)} disabled={!a.editable} className="h-8 rounded-lg bg-primary px-4 text-[12px] text-white disabled:opacity-50">
                    {a.submission ? '重交' : '提交作业'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
