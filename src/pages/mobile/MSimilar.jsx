import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import store from '../../store'
import FormulaRenderer from '../../components/common/FormulaRenderer'
import { useToast } from '../../components/common/Toast'

/**
 * M07 相似题作答（移动端）
 * E32 按源题生成变式题（服务端直接落练习记录），作答走 E33 写透后再进入自判。
 */
export default function MSimilar() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const entryId = Number(params.get('entry')) || null

  const source = useMemo(() => store.getQuestion(entryId), [entryId])
  const pending = useMemo(() => store.getPracticeQuestions(entryId || undefined), [entryId])
  const [currentId, setCurrentId] = useState(Number(params.get('q')) || pending[0]?.id || null)
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [genBusy, setGenBusy] = useState(false)

  const question = useMemo(() => store.getPracticeQuestion(currentId), [currentId])

  const generate = async () => {
    if (!source) { toast.error('请先选择一道错题'); return }
    setGenBusy(true)
    try {
      const created = await store.generateSimilar({ entryId: source.id, count: 2 })
      if (created?.length) setCurrentId(created[0].id)
      toast.success(`已生成 ${created?.length || 0} 道相似题`)
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setGenBusy(false)
    }
  }

  const submit = async () => {
    if (!question || busy) return
    if (!answer.trim()) { toast.error('请填写解题过程'); return }
    setBusy(true)
    try {
      await store.answerPractice(question.id, answer.trim())
      navigate(`/m/similar/result?q=${question.id}`)
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!question) {
    return (
      <div className="px-4 py-5">
        <h1 className="text-[20px] font-semibold text-ink">举一反三</h1>
        <p className="mt-1 text-[12px] text-sub">{source ? source.title : '从一道错题出发，练同类型的题。'}</p>
        <button onClick={generate} disabled={genBusy} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-50">
          {genBusy ? '生成中…' : '生成相似题'}
        </button>
        {pending.length > 0 && (
          <button onClick={() => setCurrentId(pending[0].id)} className="mt-3 h-10 w-full rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">
            继续未判分的 {pending.length} 道
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="px-4 py-5">
      <div className="flex items-center justify-between">
        <h1 className="text-[20px] font-semibold text-ink">举一反三</h1>
        <span className="flex h-[24px] items-center rounded-md bg-upload px-2 text-[10px] text-primaryDark">{question.difficulty}</span>
      </div>
      <div className="mt-4 rounded-lg12 border border-line bg-surface p-4">
        <div className="text-[11px] text-sub">相似题 · {question.topic}</div>
        <div className="mt-2 whitespace-pre-line text-[14px] text-ink"><FormulaRenderer content={question.stem} /></div>
      </div>
      <div className="mt-4">
        <div className="text-[11px] text-sub">我的解题过程</div>
        <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} className="mt-2 min-h-[160px] w-full rounded-md border border-line bg-surface p-3 text-[13px] outline-none focus:border-primary" />
      </div>
      <button onClick={submit} disabled={busy} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-50">
        {busy ? '提交中…' : '提交并查看参考答案'}
      </button>
    </div>
  )
}
