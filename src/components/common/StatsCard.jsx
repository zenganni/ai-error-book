/**
 * 统计卡片 StatsCard
 * 通用数据统计展示卡片，支持 highlight 强调态。
 */
export default function StatsCard({ label, value, note, highlight }) {
  return (
    <div
      className={`rounded-lg12 border border-line p-5 ${
        highlight ? 'bg-muted' : 'bg-surface'
      }`}
      style={{ minHeight: '108px' }}
    >
      <div className="text-[12px] text-sub">{label}</div>
      <div className="mt-1 text-[29px] font-semibold text-ink">{value}</div>
      <div className="mt-1 text-[10px] text-sub">{note}</div>
    </div>
  )
}
