import { useNavigate } from 'react-router-dom'
import store from '../../store'
import { getSession } from '../../utils/reviewSession'

/**
 * M08R 复习完成记录（移动端）
 * 本轮结果取复习会话里逐题自评的汇总（E38 已逐题落库）。
 */
export default function MReviewComplete() {
  const navigate = useNavigate()
  const session = getSession()
  const d = store.summarizeReview(session?.results || [])

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">记录本次复习</h1>
      <div className="mt-8 flex flex-col items-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-successBg text-2xl text-success">✓</div>
        <p className="mt-4 text-[15px] font-semibold text-ink">{d.total ? '本轮复习完成' : '本轮还没有自评记录'}</p>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        {[
          { label: '本次复习', value: d.total },
          { label: '已掌握', value: d.correct },
          { label: '有点模糊', value: d.fuzzy },
          { label: '完全不会', value: d.wrong },
        ].map((c) => (
          <div key={c.label} className="rounded-lg12 border border-line bg-surface p-4 text-center">
            <div className="text-[11px] text-sub">{c.label}</div>
            <div className="mt-1 text-[18px] font-semibold text-ink">{c.value}</div>
          </div>
        ))}
      </div>
      {d.newlyMastered > 0 && (
        <p className="mt-4 text-center text-[12px] text-sub">其中 {d.newlyMastered} 道刚跨过「已掌握」。</p>
      )}
      <button onClick={() => navigate('/m/home')} className="mt-6 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">返回首页</button>
    </div>
  )
}
