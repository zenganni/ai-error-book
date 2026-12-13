import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'

/**
 * M05 错题列表（移动端）
 * 数据来自快照门面的 E17 错题列表，状态筛选按掌握度三档。
 */
const FILTERS = ['全部', '复习中', '已掌握', '新题']

export default function MQuestionList() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState('全部')
  const list = useMemo(() => store.getQuestions(), [])
  const shown = filter === '全部' ? list : list.filter((q) => q.mastery === filter)

  const color = (s) => s === '已掌握' ? 'bg-muted text-ink' : s === '复习中' ? 'bg-upload text-primaryDark' : 'bg-tagPink text-primaryDark'

  return (
    <div className="px-4 py-5">
      <div className="flex items-center justify-between">
        <h1 className="text-[20px] font-semibold text-ink">我的错题本</h1>
        <button onClick={() => navigate('/m/upload')} className="text-[13px] text-primaryDark">+ 添加</button>
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`h-8 flex-shrink-0 rounded-full px-3 text-[12px] ${filter === f ? 'bg-primary text-white' : 'bg-surface text-sub border border-line'}`}>{f}</button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="mt-8 text-center text-[12px] text-sub">这个状态下还没有题目。</p>
      ) : (
        <div className="mt-4 space-y-3">
          {shown.map((q) => (
            <div key={q.id} onClick={() => navigate(`/m/question/${q.id}`)} className="rounded-lg12 border border-line bg-surface p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-[22px] items-center rounded-md bg-upload px-2 text-[10px] text-primaryDark">{q.subject}</span>
                <span className={`flex h-[22px] items-center rounded-md px-2 text-[10px] ${color(q.status)}`}>{q.status}</span>
              </div>
              <div className="mt-2 text-[14px] text-ink">{q.title}</div>
              <div className="mt-1 text-[11px] text-sub">{q.date} · {(q.tags || []).join(' / ') || '未打标签'}{q.nextReview ? ` · 下次 ${q.nextReview}` : ''}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
