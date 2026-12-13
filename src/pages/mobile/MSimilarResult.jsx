import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import store from '../../store'
import FormulaRenderer from '../../components/common/FormulaRenderer'
import { useToast } from '../../components/common/Toast'

/**
 * M07R 练习自判结果（移动端）
 * 参考答案由 E33 提交后回读，自判写 E34（服务端记 result 与 judgedAt）。
 */
export default function MSimilarResult() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const id = Number(params.get('q')) || null
  const r = useMemo(() => store.getPracticeQuestion(id), [id])
  const next = useMemo(() => store.getPracticeQuestions().find((p) => !p.judged && p.id !== id), [id])

  if (!r) {
    return (
      <div className="px-4 py-5">
        <h1 className="text-[20px] font-semibold text-ink">核对练习结果</h1>
        <p className="mt-4 text-[12px] text-sub">这道练习不在快照里，回到举一反三重新生成。</p>
        <button onClick={() => navigate('/m/similar')} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">去生成相似题</button>
      </div>
    )
  }

  const judge = async (correct) => {
    try {
      await store.judgePractice(r.id, correct)
      toast.success(correct ? '已记录：答对' : '已记录：答错，继续巩固')
      navigate(next ? `/m/similar?q=${next.id}${r.entryId ? `&entry=${r.entryId}` : ''}` : '/m/questions')
    } catch (e) {
      toast.error(e?.message || String(e))
    }
  }

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">核对练习结果</h1>
      <div className="mt-4 rounded-lg12 border border-line bg-surface p-4">
        <div className="text-[11px] text-sub">题干</div>
        <div className="mt-2 whitespace-pre-line text-[13px] text-ink"><FormulaRenderer content={r.stem} /></div>
      </div>
      {r.myAnswer && (
        <div className="mt-3 rounded-lg12 border border-line bg-surface p-4">
          <div className="text-[11px] text-sub">我的作答</div>
          <div className="mt-2 whitespace-pre-line text-[13px] text-ink">{r.myAnswer}</div>
        </div>
      )}
      <div className="mt-3 rounded-lg12 border border-line bg-surface p-4">
        <div className="text-[11px] text-sub">参考答案与解析</div>
        <div className="mt-2 whitespace-pre-line text-[14px] text-ink"><FormulaRenderer content={r.reference} /></div>
        {r.analysis && <div className="mt-2 whitespace-pre-line text-[13px] text-sub"><FormulaRenderer content={r.analysis} /></div>}
      </div>
      <p className="mt-3 text-[11px] text-sub">当前状态：{r.status}{r.result ? ` · ${r.result}` : ''}</p>
      <div className="mt-5 flex flex-col gap-3">
        <button onClick={() => judge(false)} className="h-10 rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">我答错了，继续巩固</button>
        <button onClick={() => judge(true)} className="h-10 rounded-lg bg-primary text-[13px] text-white hover:opacity-90">我答对了，记录结果</button>
      </div>
    </div>
  )
}
