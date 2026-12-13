import { useEffect, useState, useMemo, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { notebookApi, entryApi } from '../../api'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState, PageState } from '../../components/common/States'

/**
 * D06 本内错题列表
 * - 对接后端 GET /api/notebooks/:id/entries
 * - 关键词搜索题干（q 参数）
 * - 掌握度筛选（mastery: NEW/REVIEWING/MASTERED）
 * - 分页展示（page/pageSize）
 * - 批量选择删除（POST /api/entries/batch-delete）
 */
export default function QuestionList() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [questions, setQuestions] = useState([])
  const [notebook, setNotebook] = useState(null)
  const [keyword, setKeyword] = useState('')
  const [masteryFilter, setMasteryFilter] = useState('')
  const [selected, setSelected] = useState(new Set())
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [statusBreakdown, setStatusBreakdown] = useState({ new: 0, reviewing: 0, mastered: 0 })
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const PAGE_SIZE = 20

  const masteryMap = { NEW: '新题', REVIEWING: '复习中', MASTERED: '已掌握' }
  const masteryReverseMap = { 新题: 'NEW', 复习中: 'REVIEWING', 已掌握: 'MASTERED' }

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [nbRes, entriesRes] = await Promise.all([
        notebookApi.list({ pageSize: 100 }),
        entryApi.list(id, {
          q: keyword || undefined,
          mastery: masteryFilter ? masteryReverseMap[masteryFilter] : undefined,
          page,
          pageSize: PAGE_SIZE,
        }),
      ])
      const nb = nbRes.items?.find((n) => n.id === id)
      setNotebook(nb || null)
      setQuestions(entriesRes.items || [])
      setTotal(entriesRes.total || 0)
      setStatusBreakdown(entriesRes.statusBreakdown || { new: 0, reviewing: 0, mastered: 0 })
    } catch (e) {
      setError(e.message || '加载失败')
    } finally {
      setLoading(false)
    }
  }, [id, keyword, masteryFilter, page])

  useEffect(() => { fetchData() }, [fetchData])

  const totalPages = Math.ceil(total / PAGE_SIZE)

  const toggleSelect = (qid) => {
    setSelected((prev) => {
      const s = new Set(prev)
      s.has(qid) ? s.delete(qid) : s.add(qid)
      return s
    })
  }

  const toggleSelectAll = () => {
    if (selected.size === questions.length) setSelected(new Set())
    else setSelected(new Set(questions.map((q) => q.id)))
  }

  const handleBatchDelete = async () => {
    try {
      await entryApi.batchDelete({ entryIds: [...selected] })
      toast.success(`已删除 ${selected.size} 道错题`)
      setSelected(new Set())
      setConfirmDelete(false)
      fetchData()
    } catch (e) {
      toast.error(e.message || '删除失败')
    }
  }

  const statusColor = (s) => {
    if (s === '已掌握') return 'bg-green-100 text-green-700'
    if (s === '复习中') return 'bg-blue-100 text-blue-700'
    return 'bg-amber-100 text-amber-700'
  }

  if (loading && questions.length === 0) return <PageState loading />

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{notebook?.name || '错题本'}</h1>
          <p className="mt-3 text-xs text-sub">{total} 道错题 · 新题 {statusBreakdown.new} · 复习中 {statusBreakdown.reviewing} · 已掌握 {statusBreakdown.mastered}</p>
        </div>
        <button onClick={() => navigate('/student/upload')} className="flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">+ 添加错题</button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          value={keyword}
          onChange={(e) => { setKeyword(e.target.value); setPage(1) }}
          className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary md:w-[280px]"
          placeholder="搜索错题题干"
        />
        <select
          value={masteryFilter}
          onChange={(e) => { setMasteryFilter(e.target.value); setPage(1) }}
          className="h-[42px] rounded-md border border-line bg-surface px-3 text-sm outline-none"
        >
          <option value="">全部掌握度</option>
          <option value="新题">新题</option>
          <option value="复习中">复习中</option>
          <option value="已掌握">已掌握</option>
        </select>
        <button onClick={() => navigate('/student/questions/filter')} className="h-[42px] rounded-lg border border-line bg-surface px-4 text-sm text-ink hover:bg-canvas">更多筛选</button>
        {selected.size > 0 && (
          <>
            <span className="text-xs text-sub">已选 {selected.size} 项</span>
            <button onClick={() => setConfirmDelete(true)} className="h-[42px] rounded-lg bg-red-500 px-4 text-sm text-white hover:opacity-90">批量删除</button>
          </>
        )}
      </div>

      {error ? (
        <div className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-600">{error}</div>
      ) : questions.length === 0 ? (
        <EmptyState
          icon="📝"
          title={keyword || masteryFilter ? '没有匹配的错题' : '这本错题本还没有题'}
          desc={keyword || masteryFilter ? '调整筛选条件试试' : '点击右上角添加错题'}
          action="添加错题"
          onAction={() => navigate('/student/upload')}
        />
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          <label className="flex items-center gap-2 text-xs text-sub">
            <input type="checkbox" checked={selected.size === questions.length && questions.length > 0} onChange={toggleSelectAll} className="h-4 w-4" />
            全选当前页
          </label>
          {questions.map((q) => (
            <div key={q.id} className={`flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center ${selected.has(q.id) ? 'border-primary bg-upload/30' : ''}`}>
              <input type="checkbox" checked={selected.has(q.id)} onChange={() => toggleSelect(q.id)} className="h-4 w-4 flex-shrink-0" />
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-[26px] items-center rounded-md bg-upload px-2.5 text-[11px] text-primaryDark">{q.subject || 'GENERAL'}</span>
                  <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${statusColor(masteryMap[q.mastery] || q.mastery)}`}>{masteryMap[q.mastery] || q.mastery}</span>
                </div>
                <div className="mt-3 text-base font-semibold text-ink">{q.stem?.split('\n')[0] || '（无题干）'}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {q.tags?.map((t) => <span key={t.id || t} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-sub">{t.name || t}</span>)}
                </div>
              </div>
              <button onClick={() => navigate(`/student/question/${q.id}`)} className="flex h-10 w-[108px] flex-shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-sm text-ink hover:bg-canvas">查看详情</button>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-xs text-sub">
          <span>共 {total} 条 / 第 {page} / {totalPages} 页</span>
          <div className="flex gap-2">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-line bg-surface px-4 py-2 text-sm text-ink hover:bg-canvas disabled:opacity-50">上一页</button>
            <button disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-line bg-surface px-4 py-2 text-sm text-ink hover:bg-canvas disabled:opacity-50">下一页</button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="批量删除确认"
        description={`将删除选中的 ${selected.size} 道错题，删除后不可恢复。`}
        confirmText="确认删除"
        danger
        onConfirm={handleBatchDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  )
}
