import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'

/**
 * M01 学习首页（移动端）
 * 概览与今日复习全部读快照门面（E17 错题 / E37 今日队列 / E35 练习）。
 */
export default function MHome() {
  const navigate = useNavigate()
  const me = store.getMe()
  const questions = store.getQuestions()
  const notebooks = store.getNotebooks()
  const mastered = questions.filter((q) => q.mastery === '已掌握').length
  const today = useMemo(() => store.getTodayReview(), [])
  const practiceTotal = store.getPracticeRecords().length

  const stats = [
    { label: '累计错题', value: questions.length, note: `共 ${notebooks.length} 本错题本` },
    { label: '今日待复习', value: today.remaining, note: `已完成 ${today.doneToday} 道`, highlight: true },
    { label: '已掌握', value: mastered, note: questions.length ? `掌握率 ${Math.round((mastered / questions.length) * 100)}%` : '还没有错题' },
    { label: '累计练习', value: practiceTotal, note: '举一反三记录' },
  ]

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">你好，{me?.name || '同学'}</h1>
      <p className="mt-1 text-[12px] text-sub">今天也要继续加油！</p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-lg12 border p-4 ${s.highlight ? 'border-primary bg-upload' : 'border-line bg-surface'}`}>
            <div className="text-[11px] text-sub">{s.label}</div>
            <div className="mt-1 text-[20px] font-semibold text-ink">{s.value}</div>
            <div className="mt-1 text-[10px] text-sub">{s.note}</div>
          </div>
        ))}
      </div>

      <div className="mt-5 flex gap-3">
        <button onClick={() => navigate('/m/upload')} className="h-10 flex-1 rounded-lg bg-primary text-[13px] text-white hover:opacity-90">拍照录入</button>
        <button onClick={() => navigate('/student/whole-paper')} className="h-10 flex-1 rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">整卷上传</button>
      </div>

      <div className="mt-5 rounded-lg12 border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-ink">今日复习</span>
          <span className="text-[11px] text-sub">{today.todayCount} 道待复习</span>
        </div>
        <div className="mt-3 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${today.progress}%` }} /></div>
        <button onClick={() => navigate('/m/review')} className="mt-3 h-9 w-full rounded-lg border border-line bg-surface text-[12px] text-ink hover:bg-canvas">开始复习</button>
      </div>
    </div>
  )
}
