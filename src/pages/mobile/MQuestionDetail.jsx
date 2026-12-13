import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import store from '../../store'
import FormulaRenderer from '../../components/common/FormulaRenderer'

/**
 * M06 错题详情（移动端）
 * 按路由 id 读快照门面的 E19 详情行（含 tags / images / 复习流水口径由门面统一）。
 */
export default function MQuestionDetail() {
  const navigate = useNavigate()
  const { id } = useParams()
  const q = useMemo(() => store.getQuestion(id), [id])

  if (!q) {
    return (
      <div className="px-4 py-5">
        <h1 className="text-[20px] font-semibold text-ink">错题详情</h1>
        <p className="mt-4 text-[12px] text-sub">这道题不在本机快照里，返回列表刷新后可见。</p>
        <button onClick={() => navigate('/m/questions')} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">返回列表</button>
      </div>
    )
  }

  const logs = store.getReviewLogs(q.id)
  const lastLog = logs[0]

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">错题详情</h1>
      <div className="mt-4 rounded-lg12 border border-line bg-surface p-4">
        <div className="text-[11px] text-sub">题目</div>
        <div className="mt-2 whitespace-pre-line text-[14px] text-ink"><FormulaRenderer content={q.question || q.title} /></div>
      </div>
      <div className="mt-3 rounded-lg12 border border-line bg-surface p-4">
        <div className="text-[11px] text-sub">答案与解析</div>
        <div className="mt-2 whitespace-pre-line text-[14px] text-ink"><FormulaRenderer content={q.answer} /></div>
        <div className="mt-2 whitespace-pre-line text-[13px] text-sub"><FormulaRenderer content={q.analysis} /></div>
      </div>
      {q.note && (
        <div className="mt-3 rounded-lg12 border border-line bg-surface p-4">
          <div className="text-[11px] text-sub">我的订正</div>
          <div className="mt-2 whitespace-pre-line text-[13px] text-ink">{q.note}</div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {(q.tags || []).map((t) => <span key={t} className="flex h-[22px] items-center rounded-md bg-upload px-2 text-[10px] text-primaryDark">{t}</span>)}
      </div>
      <p className="mt-2 text-[11px] text-sub">
        错因：{q.errorType || '未标注'} · {q.grade || '未填年级'} · {q.mastery}
        {q.nextReview ? ` · 下次复习 ${q.nextReview}` : ''}
      </p>
      {lastLog && (
        <p className="mt-1 text-[11px] text-sub">上次复习：{lastLog.date} · {lastLog.result}</p>
      )}
      <div className="mt-5 flex gap-3">
        <button onClick={() => navigate(`/m/question/${q.id}/edit`)} className="h-10 flex-1 rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">编辑 / 订正</button>
        <button onClick={() => navigate(`/m/similar?entry=${q.id}`)} className="h-10 flex-1 rounded-lg bg-primary text-[13px] text-white hover:opacity-90">举一反三</button>
      </div>
    </div>
  )
}
