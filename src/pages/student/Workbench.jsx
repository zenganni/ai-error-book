import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../../context/RoleContext'
import { dashboardApi, notebookApi } from '../../api'
import StatsCard from '../../components/common/StatsCard'
import { PageState } from '../../components/common/States'

/**
 * 学生端 · 学习工作台
 * - 对接后端 stats/overview + reviews/today + notebooks + entries
 */
export default function Workbench() {
  const navigate = useNavigate()
  const { user } = useRole()
  const [notebooks, setNotebooks] = useState([])
  const [recent, setRecent] = useState([])
  const [overview, setOverview] = useState(null)
  const [todayReview, setTodayReview] = useState(null)
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    try {
      // 工作台聚合（E10）：一次请求取回统计 / 今日复习 / 最近收录，
      // 之前的 entryApi.list(null) 会打到 /notebooks/null/entries 触发 404，
      // 且 Promise.all 整体失败导致所有卡片归零。
      const [dash, nbRes] = await Promise.all([
        dashboardApi.get(),
        notebookApi.list({ pageSize: 100 }),
      ])
      setOverview(dash.stats)
      setTodayReview(dash.todayReview)
      setNotebooks(nbRes.items || [])
      setRecent(dash.recentEntries || [])
    } catch (e) {
      console.error('工作台加载失败', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const masteryMap = { NEW: '新题', REVIEWING: '复习中', MASTERED: '已掌握' }
  const statusColor = (s) => s === '已掌握' ? 'bg-green-100 text-green-700' : s === '复习中' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'

  if (loading) return <PageState loading />

  const statsCards = [
    { label: '累计错题', value: String(overview?.totalEntries || 0), note: `共 ${notebooks.length} 本错题本`, highlight: false },
    { label: '今日待复习', value: String(todayReview?.count || 0), note: '完成后更新复习计划', highlight: true },
    { label: '已掌握率', value: `${overview?.masteryRate || 0}%`, note: `已掌握 ${overview?.totalEntries ? Math.round(overview.totalEntries * (overview.masteryRate || 0) / 100) : 0} 题`, highlight: false },
    { label: '累计练习', value: String(overview?.practiceTotal || 0), note: `正确率 ${overview?.accuracy || 0}%`, highlight: false },
  ]

  const methods = [
    { label: '屏幕截图', href: '/student/upload' },
    { label: '整卷上传', href: '/student/whole-paper' },
    { label: '多图批量录入', href: '/student/batch-upload' },
  ]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div>
        <h1 className="text-[27px] font-semibold leading-none text-ink">晚上好，{user?.name || '同学'}</h1>
        <p className="mt-3 text-xs text-sub">把今天不会的题，变成明天会做的题。</p>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
        {statsCards.map((s) => <StatsCard key={s.label} {...s} />)}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[1fr_367px]">
        <section className="rounded-xl border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">收录一道错题</h2>
          <p className="mt-2 text-xs text-sub">上传清晰题目，AI 整理题干、答案与解析</p>

          <div className="mt-6">
            <label className="text-xs text-sub">存入错题本</label>
            <select className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary md:w-[390px]">
              {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
          </div>

          <div className="mt-4 flex flex-col items-start gap-4 rounded-lg border border-primary bg-upload p-5 md:flex-row md:items-center md:h-[112px]">
            <button onClick={() => navigate('/student/upload')} className="flex h-10 w-[118px] flex-shrink-0 items-center justify-center rounded-lg bg-primary text-sm text-white hover:opacity-90">选择图片</button>
            <div>
              <div className="text-lg font-semibold text-primaryDark">点击或拖拽题目图片到这里</div>
              <div className="mt-2 text-xs text-sub">JPG / PNG / WebP · 每张不超过 20 MB</div>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            {methods.map((m) => (
              <button key={m.label} onClick={() => navigate(m.href)} className="flex h-10 flex-1 items-center justify-center rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">{m.label}</button>
            ))}
          </div>
        </section>

        <section className="flex flex-col rounded-xl border border-line bg-muted p-6">
          <h2 className="text-lg font-semibold text-ink">今日复习</h2>
          <p className="mt-2 text-xs text-sub">按你的复习节奏，重新遇见旧错题</p>
          <div className="mt-5 text-4xl font-semibold leading-none text-ink">{todayReview?.count || 0} 道</div>
          <p className="mt-4 text-sm text-sub">未掌握题目需继续复习巩固</p>
          <div className="mt-6 h-[7px] w-full overflow-hidden rounded-full bg-upload">
            <div className="h-full rounded-full bg-primary" style={{ width: `${overview?.masteryRate || 0}%` }} />
          </div>
          <button onClick={() => navigate('/student/review')} className="mt-5 flex h-10 items-center justify-center rounded-lg bg-primary text-sm text-white hover:opacity-90">开始今日复习 &nbsp;→</button>
        </section>
      </div>

      <div className="mt-7 flex items-center justify-between">
        <h2 className="text-xl font-semibold text-ink">最近收录</h2>
        <button onClick={() => navigate('/student/notebook')} className="flex h-[35px] items-center justify-center rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">查看全部</button>
      </div>

      <div className="mt-3 flex flex-col gap-3">
        {recent.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-sub">还没有错题，去录入第一道吧</div>
        ) : (
          recent.map((q) => (
            <div key={q.id} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center">
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-[26px] items-center rounded-md bg-upload px-2.5 text-[11px] text-primaryDark">{q.subject || 'GENERAL'}</span>
                  <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${statusColor(masteryMap[q.mastery] || q.mastery)}`}>{masteryMap[q.mastery] || q.mastery}</span>
                </div>
                <div className="mt-4 text-base font-semibold text-ink">{q.stem?.split('\n')[0] || '（无题干）'}</div>
                <div className="mt-3 text-[11px] text-sub">
                  {[(q.tags || []).map((t) => t.name || t).filter(Boolean).join(' · '), q.createdAt?.slice(0, 10)].filter(Boolean).join(' · ')}
                </div>
              </div>
              <button onClick={() => navigate(`/student/question/${q.id}`)} className="flex h-10 w-[108px] flex-shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">查看详情</button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
