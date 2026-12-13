import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'

/**
 * 教师端 · 作业管理
 * - 作业列表（标题/班级/截止时间/提交进度/状态）
 * - 布置新作业（表单：标题/科目/题数/截止时间）
 * - 截止前提醒、迟交标记
 */
export default function Assignment() {
  const toast = useToast()
  const navigate = useNavigate()
  const [assignments, setAssignments] = useState([])
  const [showForm, setShowForm] = useState(false)
  const classes = store.getClasses()
  const [form, setForm] = useState({ title: '', subject: '数学', classId: classes[0]?.id ?? '', deadline: '', deadlineTime: '23:59', description: '' })
  const [error, setError] = useState('')

  useEffect(() => { refresh() }, [])

  const refresh = () => setAssignments(store.getAssignments())

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.title.trim()) { setError('请输入作业标题'); return }
    if (!form.classId) { setError('请选择布置班级'); return }
    if (!form.deadline) { setError('请选择截止时间'); return }
    try {
      await store.addAssignment({
        title: form.title.trim(),
        subject: form.subject,
        deadline: form.deadline,
        deadlineTime: form.deadlineTime,
        description: form.description.trim(),
        classId: form.classId,
        total: store.getClass(form.classId)?.studentCount || 0,
      })
      toast.success('作业已布置')
      setShowForm(false)
      setForm({ title: '', subject: '数学', classId: classes[0]?.id ?? '', deadline: '', deadlineTime: '23:59', description: '' })
      setError('')
    } catch (err) {
      setError(err.message)
    }
    refresh()
  }

  const statusColor = (s) => s === '即将截止' ? 'bg-red-100 text-red-700' : s === '已截止' ? 'bg-muted text-sub' : 'bg-green-100 text-green-700'

  // 提交页按作业主键定位；本地乐观行尚未拿到服务端 id 时退回本地 id
  const openSubmissions = (a, view) => {
    const params = new URLSearchParams({ assignmentId: String(a.rid ?? a.id) })
    if (view) params.set('view', view)
    navigate(`/teacher/submission?${params.toString()}`)
  }

  const progress = (a) => (a.total > 0 ? Math.min(100, (a.submitted / a.total) * 100) : 0)

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">作业管理</h1>
          <p className="mt-3 text-xs text-sub">查看已布置作业的提交进度与截止时间。</p>
        </div>
        <button onClick={() => setShowForm(!showForm)} className="flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">
          {showForm ? '取消' : '+ 布置新作业'}
        </button>
      </div>

      {showForm && (
        <div className="mt-6 rounded-xl border border-primary bg-upload p-6">
          <h2 className="text-base font-semibold text-ink">布置新作业</h2>
          <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="text-xs text-sub">作业标题 *</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none" placeholder="如：函数与方程专项练习" />
            </div>
            <div>
              <label className="text-xs text-sub">布置班级 *</label>
              <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
                <option value="">请选择</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-sub">科目</label>
              <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
                {['数学', '英语', '语文', '物理', '化学', '生物'].map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-sub">截止日期 *</label>
              <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none" />
            </div>
            <div>
              <label className="text-xs text-sub">截止时间</label>
              <input type="time" value={form.deadlineTime} onChange={(e) => setForm({ ...form, deadlineTime: e.target.value })} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none" />
            </div>
            <div className="md:col-span-2">
              <label className="text-xs text-sub">作业说明</label>
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm outline-none" placeholder="选填：范围、要求、注意事项" />
            </div>
            {error && <p className="md:col-span-2 text-xs text-red-500">{error}</p>}
            <div className="md:col-span-2 flex justify-end">
              <button type="submit" className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">确认布置</button>
            </div>
          </form>
        </div>
      )}

      {assignments.length === 0 ? (
        <EmptyState icon="📋" title="还没有作业" desc="布置第一份作业吧" />
      ) : (
        <div className="mt-6 flex flex-col gap-4">
          {assignments.map((a) => (
            <div key={a.id} className="rounded-xl border border-line bg-surface p-6">
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-ink">{a.title}</h3>
                  <div className="mt-2 text-xs text-sub">{a.subject} · {a.questionCount} 题 · 截止 {a.deadline}</div>
                </div>
                <span className={`inline-flex h-[26px] w-fit items-center rounded-md px-2.5 text-xs ${statusColor(a.status)}`}>{a.status}</span>
              </div>
              <div className="mt-5">
                <div className="mb-2 flex justify-between text-xs text-sub">
                  <span>提交进度</span>
                  <span>{a.submitted} / {a.total}</span>
                </div>
                <div className="h-[7px] w-full overflow-hidden rounded-full bg-upload">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${progress(a)}%` }} />
                </div>
              </div>
              <div className="mt-5 flex gap-3">
                <button onClick={() => openSubmissions(a)} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">查看提交情况</button>
                <button onClick={() => openSubmissions(a, 'unsubmitted')} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">查看未提交学生</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
