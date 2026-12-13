import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUpload } from '../../context/UploadContext'
import store from '../../store'
import { useToast } from '../../components/common/Toast'

/**
 * M04 AI 校对（移动端）
 * 展示 E25 的分析结果，允许人工订正后 store.addQuestion（E21）入库。
 */
export default function MProofread() {
  const navigate = useNavigate()
  const toast = useToast()
  const { aiResult, imageId, notebookId, reset } = useUpload()
  const [form, setForm] = useState({ title: '', question: '', answer: '', analysis: '', tags: [], mastery: '新题' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (aiResult) {
      setForm((f) => ({ ...f, title: aiResult.title || '', question: aiResult.question || '', answer: aiResult.answer || '', analysis: aiResult.analysis || '', tags: aiResult.tags || [] }))
    }
  }, [aiResult])

  if (!aiResult) {
    return (
      <div className="px-4 py-5">
        <h1 className="text-[20px] font-semibold text-ink">AI 校对</h1>
        <p className="mt-4 text-[12px] text-sub">还没有分析结果，请先完成拍照与 AI 分析。</p>
        <button onClick={() => navigate('/m/upload')} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">去拍照录入</button>
      </div>
    )
  }

  const allTags = [...new Set(store.getTags().flatMap((t) => [t.name, ...(t.children || []).map((c) => c.name)]))]
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const toggleTag = (tag) => setForm((f) => ({ ...f, tags: f.tags.includes(tag) ? f.tags.filter((x) => x !== tag) : [...f.tags, tag] }))

  const save = async () => {
    if (!form.title.trim() || !form.question.trim()) { toast.error('请填写题目内容'); return }
    setSaving(true)
    try {
      await store.addQuestion({
        notebookId: Number(notebookId),
        subject: aiResult.subject || '数学',
        images: imageId ? [{ imageId }] : [],
        title: form.title.trim(),
        question: form.question,
        answer: form.answer,
        analysis: form.analysis,
        tags: form.tags,
        mastery: form.mastery,
        status: form.mastery,
        source: '拍照录入',
      })
      toast.success('已入库，并生成复习计划')
      reset()
      navigate('/m/questions')
    } catch (e) {
      toast.error(e?.message || '入库失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">AI 校对</h1>
      <p className="mt-1 text-[12px] text-sub">校对后保存入库。</p>

      <div className="mt-4 space-y-4">
        <div>
          <label className="text-[11px] text-sub">题目</label>
          <textarea value={form.question} onChange={(e) => setField('question', e.target.value)} className="mt-2 min-h-[120px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary" />
        </div>
        <div>
          <label className="text-[11px] text-sub">答案</label>
          <textarea value={form.answer} onChange={(e) => setField('answer', e.target.value)} className="mt-2 min-h-[80px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary" />
        </div>
        <div>
          <label className="text-[11px] text-sub">解析</label>
          <textarea value={form.analysis} onChange={(e) => setField('analysis', e.target.value)} className="mt-2 min-h-[80px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary" />
        </div>
        <div>
          <div className="text-[11px] text-sub">知识点</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {allTags.map((tag) => (
              <button key={tag} onClick={() => toggleTag(tag)} className={`h-7 rounded-full px-3 text-[11px] ${form.tags.includes(tag) ? 'bg-primary text-white' : 'border border-line bg-surface text-sub'}`}>{tag}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-[11px] text-sub">掌握度</label>
          <select value={form.mastery} onChange={(e) => setField('mastery', e.target.value)} className="mt-2 h-10 w-full rounded-lg border border-line bg-surface px-3 text-[13px] outline-none">
            {['新题', '复习中', '已掌握'].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        {aiResult.confidence != null && (
          <p className="text-[11px] text-sub">AI 置信度 {Math.round(aiResult.confidence * 100)}%{aiResult.cached ? ' · 命中缓存' : ''}</p>
        )}
      </div>

      <button onClick={save} disabled={saving} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-50">
        {saving ? '保存中…' : '保存入库'}
      </button>
    </div>
  )
}
