import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import teacherApi from '../../api/teacher'
import { useToast } from '../../components/common/Toast'

/**
 * 教师端 · 提交情况 —— 对接 GET /api/assignments/:id/submissions 与 E103 stats
 * - 从作业列表带 assignmentId 进入时定位到该作业
 * - 未提交学生也出现在名单中（E103 detail 提供班级全量学生）
 * - 批改写 E101，已批改可查看/改分
 */
const STATUS_LABEL = {
  SUBMITTED: '已提交',
  LATE: '迟交',
  PENDING: '未提交',
  MISSING: '未提交',
  GRADED: '已批改',
}

export default function Submission() {
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryAssignmentId = searchParams.get('assignmentId')
  const view = searchParams.get('view')

  const [assignments, setAssignments] = useState([])
  const [activeId, setActiveId] = useState('')
  const [list, setList] = useState([])
  const [stats, setStats] = useState(null)
  const [gradeTarget, setGradeTarget] = useState(null)
  const [gradeScore, setGradeScore] = useState('')
  const [gradeComment, setGradeComment] = useState('')
  const [grading, setGrading] = useState(false)

  useEffect(() => {
    teacherApi.getAssignments().then((r) => {
      const items = r.items || r || []
      setAssignments(items)
      const preferred = items.find((a) => String(a.id) === String(queryAssignmentId))
      if (preferred) setActiveId(preferred.id)
      else if (items.length) setActiveId(items[0].id)
    }).catch(() => {})
    // queryAssignmentId 只用于首次定位，之后以选择器为准
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadDetail = async (id) => {
    if (!id) return
    // 切换作业时先清空上一份数据，避免新作业页面短暂显示旧名单
    setList([])
    setStats(null)
    const [subs, st] = await Promise.all([
      teacherApi.getSubmissions(id).catch(() => null),
      teacherApi.getAssignmentStats(id).catch(() => null),
    ])
    setList(subs?.items || subs || [])
    setStats(st || null)
  }

  useEffect(() => { loadDetail(activeId) }, [activeId])

  const changeAssignment = (id) => {
    setActiveId(id)
    const next = new URLSearchParams(searchParams)
    next.set('assignmentId', id)
    next.delete('view')
    setSearchParams(next, { replace: true })
  }

  const active = assignments.find((a) => String(a.id) === String(activeId))

  // 以 E103 的班级全量学生为骨架，把 E98 的提交行合进去；没有 stats 时退回提交列表
  const merged = (stats?.students || []).length
    ? stats.students.map((st) => {
      const hit = list.find((s) => String(s.studentId) === String(st.studentId))
      return hit || {
        id: `pending-${st.studentId}`,
        studentId: st.studentId,
        studentName: st.name || '未命名学生',
        status: st.late ? 'LATE' : 'PENDING',
        score: st.score ?? null,
        submittedAt: null,
      }
    })
    : list

  const rows = view === 'unsubmitted'
    ? merged.filter((r) => r.status === 'PENDING' || r.status === 'MISSING')
    : merged

  const total = stats?.total ?? active?.total ?? 0
  const submitted = stats?.submitted ?? list.filter((s) => s.status === 'SUBMITTED' || s.status === 'LATE' || s.status === 'GRADED').length
  const unsubmitted = stats?.unsubmitted ?? Math.max(0, total - submitted)
  const graded = stats?.graded ?? list.filter((s) => s.score != null).length
  const avgScore = stats?.avgScore != null ? Number(stats.avgScore).toFixed(1) : '—'

  const statusColor = (s) => s === 'GRADED' || s === 'SUBMITTED' ? 'bg-upload text-primaryDark'
    : s === 'LATE' ? 'bg-tagPink text-primaryDark'
      : 'bg-muted text-sub'

  const openGrade = (row) => {
    if (!row.studentId || row.status === 'PENDING' || row.status === 'MISSING') return
    setGradeTarget(row)
    setGradeScore(row.score == null ? '' : String(row.score))
    setGradeComment(row.comment || '')
  }

  const saveGrade = async () => {
    if (!gradeTarget || !activeId) return
    const score = Number(gradeScore)
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      toast.error('得分需为 0–100 的整数')
      return
    }
    setGrading(true)
    try {
      await teacherApi.gradeSubmission(activeId, gradeTarget.studentId, {
        score,
        comment: gradeComment.trim() || null,
      })
      toast.success('批改已保存')
      setGradeTarget(null)
      await loadDetail(activeId)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setGrading(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">提交情况</h1>
          <p className="mt-3 text-[12px] text-sub">
            {active ? `${active.title}${view === 'unsubmitted' ? ' · 仅看未提交' : ''}` : '请选择作业'}
          </p>
        </div>
        <button onClick={() => navigate('/teacher/assignment')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">返回作业列表</button>
      </div>

      {/* 作业选择器 */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <select value={activeId} onChange={(e) => changeAssignment(e.target.value)} className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none md:w-[360px]">
          {assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
        {view === 'unsubmitted' && (
          <button
            onClick={() => {
              const next = new URLSearchParams(searchParams)
              next.delete('view')
              setSearchParams(next, { replace: true })
            }}
            className="h-[42px] rounded-md border border-line bg-surface px-4 text-[12px] text-ink hover:bg-canvas"
          >
            显示全部学生
          </button>
        )}
      </div>

      {active && (
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
          <div className="rounded-lg12 border border-line bg-surface p-5"><div className="text-[12px] text-sub">班级人数</div><div className="mt-2 text-[22px] font-semibold text-ink">{total}</div></div>
          <div className="rounded-lg12 border border-line bg-surface p-5"><div className="text-[12px] text-sub">已提交</div><div className="mt-2 text-[22px] font-semibold text-ink">{submitted}</div></div>
          <div className="rounded-lg12 border border-line bg-surface p-5"><div className="text-[12px] text-sub">未提交</div><div className="mt-2 text-[22px] font-semibold text-ink">{unsubmitted}</div></div>
          <div className="rounded-lg12 border border-line bg-surface p-5"><div className="text-[12px] text-sub">已批改</div><div className="mt-2 text-[22px] font-semibold text-ink">{graded}</div></div>
          <div className="rounded-lg12 border border-line bg-surface p-5"><div className="text-[12px] text-sub">平均分</div><div className="mt-2 text-[22px] font-semibold text-ink">{avgScore}</div></div>
        </div>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-[13px]">
          <thead className="text-[12px] text-sub">
            <tr>{['学生', '状态', '得分', '提交时间', '操作'].map((h) => <th key={h} className="border-b border-line px-4 py-3 font-normal">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-sub">{view === 'unsubmitted' ? '所有学生均已提交' : '暂无提交记录'}</td></tr>
            ) : rows.map((s) => (
              <tr key={s.id} className="border-b border-line">
                <td className="px-4 py-3 text-ink">{s.studentName || '—'}</td>
                <td className="px-4 py-3"><span className={`rounded-md px-2 py-1 text-[11px] ${statusColor(s.status)}`}>{STATUS_LABEL[s.status] || s.status}</span></td>
                <td className="px-4 py-3 text-ink">{s.score ?? '—'}</td>
                <td className="px-4 py-3 text-sub">{s.submittedAt ? new Date(s.submittedAt).toLocaleString() : '—'}</td>
                <td className="px-4 py-3">
                  {s.status === 'PENDING' || s.status === 'MISSING' ? (
                    <span className="text-[12px] text-sub">未提交</span>
                  ) : (
                    <button onClick={() => openGrade(s)} className="text-[12px] text-primaryDark hover:underline">
                      {s.status === 'GRADED' ? '查看 / 改分' : '批改'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {gradeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={() => !grading && setGradeTarget(null)}>
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-ink">批改 · {gradeTarget.studentName || '学生'}</h2>
            <p className="mt-1 text-[12px] text-sub">{active?.title || ''}</p>
            <label className="mt-5 block text-xs text-sub">得分（0–100 的整数）*</label>
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={gradeScore}
              onChange={(e) => setGradeScore(e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
            />
            <label className="mt-4 block text-xs text-sub">评语</label>
            <textarea
              value={gradeComment}
              onChange={(e) => setGradeComment(e.target.value)}
              rows={3}
              placeholder="选填：指出问题或鼓励"
              className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setGradeTarget(null)} disabled={grading} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas disabled:opacity-50">取消</button>
              <button onClick={saveGrade} disabled={grading} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90 disabled:opacity-50">{grading ? '保存中…' : '保存批改'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
