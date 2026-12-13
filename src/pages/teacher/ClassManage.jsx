import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'
import StatsCard from '../../components/common/StatsCard'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'

/**
 * 教师端 · 班级与成员管理
 * - 班级列表切换
 * - 班级码展示、复制、重新生成
 * - 成员列表，支持移出班级（二次确认）
 */
export default function ClassManage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [classes, setClasses] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [activeTab, setActiveTab] = useState('members')
  const [confirmRemove, setConfirmRemove] = useState(null) // memberId

  useEffect(() => { refresh() }, [])

  const refresh = () => {
    const cls = store.getClasses()
    setClasses(cls)
    if (cls.length && !activeId) setActiveId(cls[0].id)
  }

  const active = classes.find((c) => c.id === activeId)
  const members = active ? (active.members || []).map((id) => store.getUserById(id)).filter(Boolean) : []
  const teaching = activeId ? store.getTeachingStats(activeId) : null

  const stats = [
    { label: '班级数', value: String(classes.length), note: '本学期任课班级', highlight: false },
    { label: '学生总数', value: String(classes.reduce((s, c) => s + c.studentCount, 0)), note: '在册学生', highlight: true },
    { label: '待批提交', value: String(teaching?.pendingGrading ?? 0), note: '待批改提交', highlight: false },
    { label: '平均掌握率', value: `${teaching?.masteredRate ?? 0}%`, note: '全班平均', highlight: false },
  ]

  const handleRemove = async () => {
    if (!active || !confirmRemove) return
    try {
      await store.removeMember(active.id, confirmRemove)
      toast.success('已移出班级')
    } catch (e) {
      toast.error(e.message)
    }
    setConfirmRemove(null)
    refresh()
  }

  const handleRegenCode = async () => {
    if (!active) return
    try {
      await store.regenerateClassCode(active.id)
      toast.success('班级码已重新生成')
    } catch (e) {
      toast.error(e.message)
    }
    refresh()
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">我的班级</h1>
          <p className="mt-3 text-xs text-sub">管理班级学生与作业</p>
        </div>
        <button onClick={() => navigate('/teacher/class/new')} className="flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">创建新班级</button>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
        {stats.map((s) => <StatsCard key={s.label} {...s} />)}
      </div>

      {/* 班级选择器 */}
      <div className="mt-6 flex flex-wrap gap-2">
        {classes.map((c) => (
          <button
            key={c.id}
            onClick={() => setActiveId(c.id)}
            className={`rounded-lg px-4 py-2 text-sm ${activeId === c.id ? 'bg-primary text-white' : 'border border-line bg-surface text-ink hover:bg-canvas'}`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {active ? (
        <>
          <div className="mt-6 rounded-xl border border-line bg-surface p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-ink">{active.name}</h2>
                <div className="mt-4 text-base text-ink">班级码：<span className="font-semibold">{active.code}</span> &nbsp;/&nbsp; {active.studentCount} 名学生</div>
                <p className="mt-3 text-xs text-sub">将班级码发给学生，学生可凭码加入。</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => { navigator.clipboard?.writeText(active.code); toast.success('已复制班级码') }} className="h-10 rounded-lg border border-line bg-surface px-4 text-sm text-ink hover:bg-canvas">复制班级码</button>
                <button onClick={handleRegenCode} className="h-10 rounded-lg border border-line bg-surface px-4 text-sm text-ink hover:bg-canvas">重新生成</button>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            {['members', 'assignment', 'submission'].map((t) => (
              <button
                key={t}
                onClick={() => {
                  setActiveTab(t)
                  if (t === 'assignment') navigate('/teacher/assignment')
                  if (t === 'submission') navigate('/teacher/submission')
                }}
                className={`flex h-10 items-center justify-center rounded-lg px-5 text-sm ${activeTab === t ? 'bg-upload text-ink' : 'border border-line bg-surface text-ink hover:bg-canvas'}`}
              >
                {t === 'members' ? '班级成员' : t === 'assignment' ? '作业管理' : '提交情况'}
              </button>
            ))}
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[500px] text-left">
              <thead>
                <tr className="border-b border-line text-xs text-sub">
                  <th className="px-6 py-4 font-normal">学生</th>
                  <th className="px-6 py-4 font-normal">加入时间</th>
                  <th className="px-6 py-4 font-normal">操作</th>
                </tr>
              </thead>
              <tbody>
                {members.length === 0 ? (
                  <tr><td colSpan={3} className="px-6 py-8 text-center text-sm text-sub">暂无成员，学生凭班级码加入</td></tr>
                ) : members.map((m) => (
                  <tr key={m.id} className="border-b border-line last:border-0">
                    <td className="px-6 py-4 text-sm text-ink">{m.name}</td>
                    <td className="px-6 py-4 text-xs text-sub">{m.joinedAt || m.lastActive || active.createdAt}</td>
                    <td className="px-6 py-4">
                      <button onClick={() => setConfirmRemove(m.id)} className="inline-flex h-[35px] items-center justify-center rounded-lg bg-tagPink px-4 text-sm text-primaryDark hover:opacity-90">移出本班</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <EmptyState icon="🏫" title="还没有班级" desc="创建第一个班级开始教学" action="创建班级" onAction={() => navigate('/teacher/class/new')} />
      )}

      <ConfirmDialog
        open={!!confirmRemove}
        title="移出班级？"
        description={`确定将该学生移出班级吗？移出后学生需重新凭班级码加入。`}
        confirmText="确认移出"
        danger
        onConfirm={handleRemove}
        onCancel={() => setConfirmRemove(null)}
      />
    </div>
  )
}
