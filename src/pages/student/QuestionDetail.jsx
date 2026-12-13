import { useEffect, useState, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { entryApi, notebookApi } from '../../api'
import FormulaRenderer from '../../components/common/FormulaRenderer'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { useToast } from '../../components/common/Toast'
import { EmptyState, PageState } from '../../components/common/States'

/**
 * D20 错题详情
 * - 对接后端 GET /api/entries/:id
 * - 展示题干、答案、解析、标签、笔记、元数据
 * - 编辑、举一反三、重新生成解析入口
 */
export default function QuestionDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [q, setQ] = useState(null)
  const [notebook, setNotebook] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const entry = await entryApi.detail(id)
      setQ(entry)
      if (entry.notebookId) {
        const nbRes = await notebookApi.list({ pageSize: 100 })
        setNotebook(nbRes.items?.find((n) => n.id === entry.notebookId) || null)
      }
    } catch (e) {
      setError(e.message || '加载失败')
      setQ(null)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { fetchData() }, [fetchData])

  if (loading) return <PageState loading />
  if (error || !q) return <EmptyState icon="❓" title="错题不存在" desc="该错题可能已被删除" action="返回列表" onAction={() => navigate('/student/notebook')} />

  const masteryMap = { NEW: '新题', REVIEWING: '复习中', MASTERED: '已掌握' }
  const statusColor = q.mastery === 'MASTERED' ? 'bg-green-100 text-green-700' : q.mastery === 'REVIEWING' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'

  const handleDelete = async () => {
    try {
      await entryApi.remove(q.id)
      toast.success('已删除')
      navigate(`/student/notebook/${q.notebookId}`)
    } catch (e) {
      toast.error(e.message || '删除失败')
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{q.stem?.split('\n')[0] || '（无题干）'}</h1>
          <p className="mt-3 text-xs text-sub">{notebook?.name} · {q.createdAt?.slice(0, 10)} 收录</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`flex h-[26px] items-center rounded-md px-2.5 text-xs ${statusColor}`}>{masteryMap[q.mastery] || q.mastery}</span>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-xl border border-line bg-surface p-6">
            <div className="text-xs text-sub">题目</div>
            <div className="mt-3 text-[15px] text-ink"><FormulaRenderer content={q.stem} /></div>
          </div>
          <div className="rounded-xl border border-line bg-surface p-6">
            <div className="text-xs text-sub">答案</div>
            <div className="mt-3 text-[15px] text-ink"><FormulaRenderer content={q.answer} /></div>
          </div>
          <div className="rounded-xl border border-line bg-surface p-6">
            <div className="text-xs text-sub">解析</div>
            <div className="mt-3 text-[15px] text-ink"><FormulaRenderer content={q.analysis} /></div>
          </div>
          {q.note && (
            <div className="rounded-xl border border-line bg-surface p-6">
              <div className="text-xs text-sub">我的订正 / 笔记</div>
              <div className="mt-3 text-[15px] text-ink">{q.note}</div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-surface p-6">
            <div className="text-xs text-sub">标签</div>
            <div className="mt-3 flex flex-wrap gap-2">
              {q.tags?.map((t) => <span key={t.id || t} className="flex h-[24px] items-center rounded-md bg-upload px-2 text-[11px] text-primaryDark">{t.name || t}</span>)}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface p-6 space-y-2">
            <InfoRow label="来源" value={q.source} />
            <InfoRow label="错误类型" value={q.errorStatus} />
            <InfoRow label="年级学期" value={q.gradeTerm} />
            <InfoRow label="试卷等级" value={q.paperLevel} />
            <InfoRow label="下次复习" value={q.nextReviewAt?.slice(0, 10)} />
          </div>
          <button onClick={() => navigate('/student/similar')} className="h-10 w-full rounded-lg bg-primary text-sm text-white hover:opacity-90">举一反三</button>
          <button onClick={() => navigate(`/student/question/${q.id}/edit`)} className="h-10 w-full rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">编辑 / 订正</button>
          <button onClick={() => navigate('/student/review')} className="h-10 w-full rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">加入今日复习</button>
          <button onClick={() => setConfirmDelete(true)} className="h-10 w-full rounded-lg border border-red-200 bg-surface text-sm text-red-500 hover:bg-red-50">删除错题</button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="删除错题？"
        description="删除后不可恢复，相关复习记录也会移除。"
        confirmText="确认删除"
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  )
}

function InfoRow({ label, value }) {
  return (
    <div className="flex justify-between text-xs">
      <span className="text-sub">{label}</span>
      <span className="text-ink">{value || '—'}</span>
    </div>
  )
}
