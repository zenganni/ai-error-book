import { useEffect, useState, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { entryApi, tagApi } from '../../api'
import { useToast } from '../../components/common/Toast'
import { PageState } from '../../components/common/States'

const ERROR_TYPES = ['概念不清', '计算错误', '审题错误', '记忆错误', '方法错误', '粗心大意']
const ERROR_STATUS_MAP = { 概念不清: 'WRONG', 计算错误: 'WRONG', 审题错误: 'WRONG', 记忆错误: 'WRONG', 方法错误: 'WRONG', 粗心大意: 'WRONG' }
const MASTERY_MAP = { NEW: '新题', REVIEWING: '复习中', MASTERED: '已掌握' }
const MASTERY_REVERSE = { 新题: 'NEW', 复习中: 'REVIEWING', 已掌握: 'MASTERED' }

/**
 * D21 编辑错题 / D22 重新生成解析
 * - 对接后端 PATCH /api/entries/:id
 * - 重新生成解析（POST /api/entries/:id/regenerate）
 */
export default function EditQuestion() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [q, setQ] = useState(null)
  const [tagOptions, setTagOptions] = useState([])
  const [newAnalysis, setNewAnalysis] = useState('')
  const [regenerating, setRegenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    try {
      const [entry, tagsRes] = await Promise.all([
        entryApi.detail(id),
        tagApi.list(),
      ])
      setQ({
        ...entry,
        tags: entry.tags?.map((t) => t.id) || [],
      })
      setTagOptions(tagsRes.items || [])
    } catch (e) {
      toast.error(e.message || '加载失败')
      navigate('/student/notebook')
    } finally {
      setLoading(false)
    }
  }, [id, navigate, toast])

  useEffect(() => { fetchData() }, [fetchData])

  if (loading) return <PageState loading />
  if (!q) return null

  const setField = (k, v) => setQ((p) => ({ ...p, [k]: v }))

  const handleSave = async () => {
    setSaving(true)
    try {
      await entryApi.update(q.id, {
        stem: q.stem,
        answer: q.answer,
        analysis: q.analysis,
        note: q.note,
        subject: q.subject,
        gradeTerm: q.gradeTerm,
        paperLevel: q.paperLevel,
        errorStatus: q.errorStatus,
        mastery: q.mastery,
        tagIds: q.tags,
      })
      toast.success('保存成功')
      navigate(`/student/question/${q.id}`)
    } catch (e) {
      toast.error(e.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleRegenerate = async () => {
    setRegenerating(true)
    try {
      const res = await entryApi.regenerate(q.id, 'GENERAL')
      setNewAnalysis(res.analysis || '（AI 未返回新解析）')
    } catch (e) {
      toast.error(e.message || '生成失败')
    } finally {
      setRegenerating(false)
    }
  }

  const handleUseNew = () => {
    setQ((p) => ({ ...p, analysis: newAnalysis }))
    setNewAnalysis('')
    toast.success('已使用新解析，请保存')
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">编辑错题</h1>
      <p className="mt-3 text-xs text-sub">修改后保存，或重新生成解析。</p>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[
          { label: '题目内容', key: 'stem', minH: 180 },
          { label: '答案', key: 'answer', minH: 100 },
          { label: '解析', key: 'analysis', minH: 140 },
          { label: '订正 / 笔记', key: 'note', minH: 100 },
        ].map((f) => (
          <div key={f.key}>
            <label className="text-xs text-sub">{f.label}</label>
            <textarea
              value={q[f.key] || ''}
              onChange={(e) => setField(f.key, e.target.value)}
              className="mt-2 w-full rounded-md border border-line bg-canvas p-3 text-sm outline-none focus:border-primary"
              style={{ minHeight: f.minH }}
            />
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div>
          <label className="text-xs text-sub">学科</label>
          <input value={q.subject || ''} onChange={(e) => setField('subject', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none" placeholder="如 MATH" />
        </div>
        <div>
          <label className="text-xs text-sub">年级学期</label>
          <select value={q.gradeTerm || ''} onChange={(e) => setField('gradeTerm', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            <option value="">请选择</option>
            {['高一上', '高一下', '高二上', '高二下', '高三上', '高三下'].map((g) => <option key={g}>{g}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-sub">掌握度</label>
          <select value={q.mastery || ''} onChange={(e) => setField('mastery', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            <option value="NEW">新题</option>
            <option value="REVIEWING">复习中</option>
            <option value="MASTERED">已掌握</option>
          </select>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="text-xs text-sub">错误类型</label>
          <select value={q.errorStatus || ''} onChange={(e) => setField('errorStatus', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            <option value="">请选择</option>
            <option value="WRONG">答错</option>
            <option value="UNANSWERED">未作答</option>
            <option value="UNKNOWN">未知</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-sub">试卷等级</label>
          <select value={q.paperLevel || ''} onChange={(e) => setField('paperLevel', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
            <option value="">请选择</option>
            {['A 卷', 'B 卷', 'C 卷'].map((g) => <option key={g}>{g}</option>)}
          </select>
        </div>
      </div>

      {/* 标签选择 */}
      <div className="mt-4">
        <label className="text-xs text-sub">知识点标签（最多 5 个）</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {tagOptions.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                const tags = q.tags.includes(t.id)
                  ? q.tags.filter((x) => x !== t.id)
                  : q.tags.length >= 5 ? q.tags : [...q.tags, t.id]
                setField('tags', tags)
              }}
              className={`h-8 rounded-lg px-3 text-xs ${q.tags.includes(t.id) ? 'bg-primary text-white' : 'bg-canvas text-ink hover:bg-line'}`}
            >
              {t.name}
            </button>
          ))}
        </div>
      </div>

      {/* 重新生成解析 */}
      <div className="mt-6 rounded-xl border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold text-ink">重新生成解析</div>
            <p className="mt-1 text-xs text-sub">对比 AI 新旧解析，选择更合适的一版。</p>
          </div>
          <button onClick={handleRegenerate} disabled={regenerating} className="h-9 rounded-lg bg-primary px-4 text-sm text-white hover:opacity-90 disabled:opacity-60">
            {regenerating ? '生成中…' : '重新生成'}
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-line bg-canvas p-4">
            <div className="text-xs text-sub">原解析</div>
            <div className="mt-2 text-sm text-ink whitespace-pre-line">{q.analysis}</div>
          </div>
          <div className={`rounded-lg border p-4 ${newAnalysis ? 'border-primary bg-upload' : 'border-line bg-canvas'}`}>
            <div className="text-xs text-primaryDark">新解析</div>
            <div className="mt-2 text-sm text-ink whitespace-pre-line">{newAnalysis || '（点击"重新生成"后显示）'}</div>
          </div>
        </div>
        {newAnalysis && (
          <div className="mt-4 flex justify-end gap-3">
            <button onClick={() => setNewAnalysis('')} className="h-9 rounded-lg border border-line bg-surface px-4 text-sm text-ink hover:bg-canvas">放弃新解析</button>
            <button onClick={handleUseNew} className="h-9 rounded-lg bg-primary px-4 text-sm text-white hover:opacity-90">使用新解析</button>
          </div>
        )}
      </div>

      <div className="mt-6 flex justify-between">
        <button onClick={() => navigate(`/student/question/${q.id}`)} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">返回详情</button>
        <button onClick={handleSave} disabled={saving} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90 disabled:opacity-60">{saving ? '保存中…' : '保存修改'}</button>
      </div>
    </div>
  )
}
