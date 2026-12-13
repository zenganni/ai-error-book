import { useNavigate } from 'react-router-dom'
import store from '../../store'
import { startSession } from '../../utils/reviewSession'

/**
 * M08 今日复习（移动端）
 * 队列与进度来自 E37（经门面 getTodayReview），进入回忆作答前起一轮会话。
 */
export default function MReview() {
  const navigate = useNavigate()
  const d = store.getTodayReview()

  const begin = () => {
    if (!d.items.length) return
    startSession(d.items)
    navigate(`/m/review/answer?entry=${d.items[0].entryId}`)
  }

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">今日复习</h1>
      <p className="mt-1 text-[12px] text-sub">每天再想起一次。</p>
      <div className="mt-4 rounded-lg12 border border-line bg-surface p-4">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-sub">今日待复习 {d.todayCount} 道 / 已完成 {d.doneToday} 道</span>
        </div>
        <div className="mt-3 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${d.progress}%` }} /></div>
        <p className="mt-2 text-[11px] text-sub">已完成今日任务的 {d.progress}%{d.overdue ? ` · 逾期 ${d.overdue} 道` : ''}</p>
      </div>
      {d.items.length === 0 ? (
        <p className="mt-6 text-center text-[12px] text-sub">今天没有到期的题目，先去录入新错题吧。</p>
      ) : (
        <div className="mt-4 space-y-3">
          {d.items.map((it) => (
            <div key={it.entryId} onClick={() => { startSession(d.items); navigate(`/m/review/answer?entry=${it.entryId}`) }} className="rounded-lg12 border border-line bg-surface p-4">
              <div className="text-[14px] font-semibold text-ink">{it.title}</div>
              <div className="mt-1 text-[11px] text-sub">
                第 {it.round} 轮 · {it.topic}{it.overdue ? ` · 逾期 ${it.overdueDays} 天` : ''}
              </div>
            </div>
          ))}
        </div>
      )}
      <button onClick={begin} disabled={!d.items.length} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-50">开始复习</button>
    </div>
  )
}
