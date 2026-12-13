import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useUpload } from '../../context/UploadContext'
import store from '../../store'
import FormulaRenderer from '../../components/common/FormulaRenderer'
import { useToast } from '../../components/common/Toast'

/**
 * D11 AI 结果人工校对
 * - 左右对照：左侧原图，右侧编辑表单
 * - 题干/答案/解析支持 Markdown+LaTeX 实时预览
 * - 知识点标签选择、掌握度、来源、错误类型
 * - 2 秒防重提交（幂等键）
 * - 保存后入库并生成复习计划
 */
const ERROR_TYPES = ['概念不清', '计算错误', '审题错误', '记忆错误', '方法错误', '粗心大意']
const SOURCES = ['拍照录入', '考试', '作业', '练习', '自测']

export default function Proofread() {
  const navigate = useNavigate()
  const toast = useToast()
  const { aiResult, imageData, imageId, notebookId, update, reset } = useUpload()

  const [form, setForm] = useState({
    title: '', question: '', answer: '', analysis: '',
    tags: [], mastery: '新题', source: '拍照录入', errorType: '', note: '',
    grade: '高一上', level: 'A 卷',
  })
  const [showPreview, setShowPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [lastSubmit, setLastSubmit] = useState(0)

  useEffect(() => {
    if (aiResult) {
      setForm({
        title: aiResult.title || '',
        question: aiResult.question || '',
        answer: aiResult.answer || '',
        analysis: aiResult.analysis || '',
        tags: aiResult.tags || [],
        errorType: aiResult.errorType || '',
      })
    }
  }, [aiResult])

  if (!aiResult) {
    toast.error('请先完成 AI 分析')
    navigate('/student/upload')
    return null
  }

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const toggleTag = (tag) => {
    setForm((f) => ({
      ...f,
      tags: f.tags.includes(tag) ? f.tags.filter((t) => t !== tag) : [...f.tags, tag],
    }))
  }

  const handleSave = async () => {
    // 2 秒防重
    const now = Date.now()
    if (now - lastSubmit < 2000) {
      toast.warning('请勿重复提交')
      return
    }
    if (!form.title.trim() || !form.question.trim()) {
      toast.error('请填写题目内容')
      return
    }
    setLastSubmit(now)
    setSaving(true)

    try {
      const q = await store.addQuestion({
        notebookId: Number(notebookId),
        subject: aiResult.subject || '数学',
        images: imageId ? [{ imageId }] : [],
        title: form.title.trim(),
        question: form.question,
        answer: form.answer,
        analysis: form.analysis,
        note: form.note,
        tags: form.tags,
        mastery: form.mastery,
        status: form.mastery,
        source: form.source,
        errorType: form.errorType,
        grade: form.grade,
        level: form.level,
      })
      toast.success('已成功入库')
      reset()
      navigate('/student/upload/done', { state: { questionId: q.id } })
    } catch (e) {
      toast.error(e.message || '入库失败')
    } finally {
      setSaving(false)
    }
  }

  // 知识点树无端点（G-01），标签选择直接用 E20 标签树的全部节点名
  const allTags = [...new Set(store.getTags().flatMap((t) => [t.name, ...(t.children || []).map((c) => c.name)]))]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">校对并保存</h1>
      <p className="mt-3 text-xs text-sub">AI 已识别内容，请校对；保存后入库。</p>

      <div className="mt-6 flex items-center gap-2 flex-wrap">
        {['上传图片', '裁剪与调整', 'AI 分析', '校对并保存'].map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs text-white">{i + 1}</div>
            <span className="text-sm text-ink">{s}</span>
            {i < 3 && <span className="text-sub">→</span>}
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 左侧原图 */}
        <div className="rounded-xl border border-line bg-surface p-6">
          <div className="flex items-center justify-between">
            <span className="text-xs text-sub">原图</span>
            <span className="text-xs text-sub">原题图片保留，便于对照。</span>
          </div>
          <div className="mt-4 flex aspect-[4/3] items-center justify-center rounded-lg bg-muted">
            {imageData ? <img src={imageData} alt="原题" className="max-h-full max-w-full rounded" /> : <span className="text-sm text-sub">题目图片</span>}
          </div>
          {aiResult.confidence != null && (
            <div className="mt-3 text-xs text-sub">
              AI 置信度 {Math.round(aiResult.confidence * 100)}%
              {aiResult.cached ? ' · 命中缓存，未重复调用模型' : ''}
              {aiResult.gradeTerm ? ` · ${aiResult.gradeTerm}` : ''}
            </div>
          )}
        </div>

        {/* 右侧编辑 */}
        <div className="rounded-xl border border-line bg-surface p-6 space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs text-sub">题目内容</label>
              <button onClick={() => setShowPreview(!showPreview)} className="text-xs text-primaryDark">{showPreview ? '编辑' : '预览'}</button>
            </div>
            {showPreview ? (
              <div className="mt-2 min-h-[140px] rounded-md border border-line bg-canvas p-3 text-sm"><FormulaRenderer content={form.question} /></div>
            ) : (
              <textarea value={form.question} onChange={(e) => setField('question', e.target.value)} className="mt-2 min-h-[140px] w-full rounded-md border border-line bg-canvas p-3 text-sm outline-none focus:border-primary" placeholder="题目内容（支持 LaTeX 公式）" />
            )}
          </div>
          <div>
            <label className="text-xs text-sub">答案</label>
            <textarea value={form.answer} onChange={(e) => setField('answer', e.target.value)} className="mt-2 min-h-[80px] w-full rounded-md border border-line bg-canvas p-3 text-sm outline-none focus:border-primary" placeholder="参考答案" />
          </div>
          <div>
            <label className="text-xs text-sub">解析</label>
            <textarea value={form.analysis} onChange={(e) => setField('analysis', e.target.value)} className="mt-2 min-h-[80px] w-full rounded-md border border-line bg-canvas p-3 text-sm outline-none focus:border-primary" placeholder="AI 解析（可编辑）" />
          </div>
          <div>
            <label className="text-xs text-sub">我的订正/笔记</label>
            <textarea value={form.note} onChange={(e) => setField('note', e.target.value)} className="mt-2 min-h-[60px] w-full rounded-md border border-line bg-canvas p-3 text-sm outline-none focus:border-primary" placeholder="选填" />
          </div>
        </div>
      </div>

      {/* 元数据 */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div>
          <label className="text-xs text-sub">知识点（多选）</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {allTags.map((t) => (
              <button key={t} onClick={() => toggleTag(t)} className={`rounded-full px-3 py-1 text-xs ${form.tags.includes(t) ? 'bg-primary text-white' : 'bg-muted text-sub'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs text-sub">掌握度</label>
          <select value={form.mastery} onChange={(e) => setField('mastery', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            <option value="新题">新题</option>
            <option value="复习中">复习中</option>
            <option value="已掌握">已掌握</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-sub">来源</label>
          <select value={form.source} onChange={(e) => setField('source', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-sub">错误类型</label>
          <select value={form.errorType} onChange={(e) => setField('errorType', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            <option value="">请选择</option>
            {ERROR_TYPES.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-sub">年级学期</label>
          <select value={form.grade} onChange={(e) => setField('grade', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            {['高一上', '高一下', '高二上', '高二下', '高三上', '高三下'].map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-sub">试卷等级</label>
          <select value={form.level} onChange={(e) => setField('level', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            {['A 卷', 'B 卷', 'C 卷'].map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
      </div>

      <div className="mt-6 flex justify-between">
        <button onClick={() => navigate('/student/upload/analyzing')} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">上一步</button>
        <div className="flex gap-3">
          <button onClick={() => { reset(); navigate('/student/upload') }} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">取消录入</button>
          <button onClick={handleSave} disabled={saving} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90 disabled:opacity-60">
            {saving ? '保存中…' : '保存并入库'}
          </button>
        </div>
      </div>
    </div>
  )
}
