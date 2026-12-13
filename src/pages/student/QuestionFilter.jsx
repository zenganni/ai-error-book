import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { notebookApi, entryApi, tagApi } from '../../api'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { PageState, EmptyState } from '../../components/common/States'

/**
 * D07 组合筛选与批量操作
 * - 对接后端：先选错题本，再按条件筛选
 * - 支持批量删除（POST /api/entries/batch-delete）
 */
export default function QuestionFilter() {
  const navigate = useNavigate()
  const toast = useToast()
  const [notebooks, setNotebooks] = useState([])
  const [selectedNb, setSelectedNb] = useState('')
  const [list, setList] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState(new Set())
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 20

  const [filters, setFilters] = useState({
    q: '',
    mastery: '',
    errorStatus: '',
    subject: '',
    gradeTerm: '',
    paperLevel: '',
    from: '',
    to: '',
  })

  // 加载错题本列表
  useEffect(() => {
    notebookApi.list({ pageSize: 100 }).then((res) => {
      const items = res.items || []
      setNotebooks(items)
      if (items.length && !selectedNb) setSelectedNb(items[0].id)
    }).catch(() => {})
  }, [])

  const fetchEntries = useCallback(async () => {
    if (!selectedNb) return
    setLoading(true)
    try {
      const params = { page, pageSize: PAGE_SIZE }
      if (filters.q) params.q = filters.q
      if (filters.mastery) params.mastery = filters.mastery
      if (filters.errorStatus) params.errorStatus = filters.errorStatus
      if (filters.subject) params.subject = filters.subject
      if (filters.gradeTerm) params.gradeTerm = filters.gradeTerm
      if (filters.paperLevel) params.paperLevel = filters.paperLevel
      if (filters.from) params.from = filters.from
      if (filters.to) params.to = filters.to
      const res = await entryApi.list(selectedNb, params)
      setList(res.items || [])
      setTotal(res.total || 0)
    } catch (e) {
      toast.error(e.message || '加载失败')
    } finally {
      setLoading(false)
    }
  }, [selectedNb, filters, page, toast])

  useEffect(() => { fetchEntries() }, [fetchEntries])

  const setFilter = (k, v) => {
    setFilters((f) => ({ ...f, [k]: v }))
    setPage(1)
  }

  const handleReset = () => {
    setFilters({ q: '', mastery: '', errorStatus: '', subject: '', gradeTerm: '', paperLevel: '', from: '', to: '' })
    setPage(1)
  }

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const s = new Set(prev)
      s.has(id) ? s.delete(id) : s.add(id)
      return s
    })
  }

  const handleBatchDelete = async () => {
    try {
      await entryApi.batchDelete({ entryIds: [...selected] })
      toast.success(`已删除 ${selected.size} 道错题`)
      setSelected(new Set())
      setConfirmDelete(false)
      fetchEntries()
    } catch (e) {
      toast.error(e.message || '删除失败')
    }
  }

  const totalPages = Math.ceil(total / PAGE_SIZE)
  const masteryMap = { NEW: '新题', REVIEWING: '复习中', MASTERED: '已掌握' }
  const masteryReverse = { 新题: 'NEW', 复习中: 'REVIEWING', 已掌握: 'MASTERED' }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">筛选你的薄弱点</h1>
      <p className="mt-3 text-[12px] text-sub">当前筛选结果：{total} 道错题</p>

      <div className="mt-6 rounded-lg border border-line bg-surface p-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <label className="text-[12px] text-sub">错题本</label>
            <select
              value={selectedNb}
              onChange={(e) => { setSelectedNb(e.target.value); setPage(1) }}
              className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none focus:border-primary"
            >
              {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] text-sub">关键词</label>
            <input
              value={filters.q}
              onChange={(e) => setFilter('q', e.target.value)}
              className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none focus:border-primary"
              placeholder="搜索题干"
            />
          </div>
          <div>
            <label className="text-[12px] text-sub">掌握度</label>
            <select
              value={filters.mastery ? masteryMap[filters.mastery] : ''}
              onChange={(e) => setFilter('mastery', e.target.value ? masteryReverse[e.target.value] : '')}
              className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none"
            >
              <option value="">全部</option>
              <option value="新题">新题</option>
              <option value="复习中">复习中</option>
              <option value="已掌握">已掌握</option>
            </select>
          </div>
          <div>
            <label className="text-[12px] text-sub">错误类型</label>
            <select
              value={filters.errorStatus}
              onChange={(e) => setFilter('errorStatus', e.target.value)}
              className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none"
            >
              <option value="">全部</option>
              <option value="WRONG">答错</option>
              <option value="UNANSWERED">未作答</option>
              <option value="UNKNOWN">未知</option>
            </select>
          </div>
          <div>
            <label className="text-[12px] text-sub">年级学期</label>
            <select
              value={filters.gradeTerm}
              onChange={(e) => setFilter('gradeTerm', e.target.value)}
              className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none"
            >
              <option value="">全部</option>
              {['高一上', '高一下', '高二上', '高二下', '高三上', '高三下'].map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] text-sub">试卷等级</label>
            <select
              value={filters.paperLevel}
              onChange={(e) => setFilter('paperLevel', e.target.value)}
              className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none"
            >
              <option value="">全部</option>
              {['A 卷', 'B 卷', 'C 卷'].map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] text-sub">开始日期</label>
            <input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none" />
          </div>
          <div>
            <label className="text-[12px] text-sub">结束日期</label>
            <input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} className="mt-3 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none" />
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button onClick={() => navigate(-1)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">收起筛选</button>
          <button onClick={handleReset} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">重置</button>
          <button onClick={fetchEntries} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">应用筛选</button>
        </div>
      </div>

      {loading ? (
        <PageState loading />
      ) : list.length === 0 ? (
        <EmptyState icon="🔍" title="没有匹配的错题" desc="调整筛选条件试试" />
      ) : (
        <>
          <div className="mt-4 flex items-center justify-between">
            <span className="text-[12px] text-sub">已勾选 {selected.size} 道 / 当前条件共 {total} 道</span>
            <div className="flex gap-2">
              {selected.size > 0 && (
                <button onClick={() => setConfirmDelete(true)} className="h-9 rounded-lg bg-red-500 px-4 text-[13px] text-white hover:opacity-90">删除所选</button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-3">
            {list.map((q) => (
              <div key={q.id} className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5 sm:flex-row sm:items-center">
                <input type="checkbox" checked={selected.has(q.id)} onChange={() => toggleSelect(q.id)} className="h-4 w-4 flex-shrink-0 accent-primary" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="flex h-[26px] items-center rounded-md bg-upload px-2.5 text-[11px] text-primaryDark">{q.subject || 'GENERAL'}</span>
                    <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${q.mastery === 'MASTERED' ? 'bg-green-100 text-green-700' : q.mastery === 'REVIEWING' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>{masteryMap[q.mastery] || q.mastery}</span>
                  </div>
                  <div className="mt-3 text-[16px] font-semibold text-ink">{q.stem?.split('\n')[0] || '（无题干）'}</div>
                  <div className="mt-2 text-[11px] text-sub">{q.gradeTerm} · {q.paperLevel} · {q.errorStatus}</div>
                </div>
                <button onClick={() => navigate(`/student/question/${q.id}`)} className="h-10 w-[108px] flex-shrink-0 rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">查看详情</button>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-xs text-sub">
              <span>共 {total} 条 / 第 {page} / {totalPages} 页</span>
              <div className="flex gap-2">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-line bg-surface px-4 py-2 text-sm text-ink hover:bg-canvas disabled:opacity-50">上一页</button>
                <button disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-line bg-surface px-4 py-2 text-sm text-ink hover:bg-canvas disabled:opacity-50">下一页</button>
              </div>
            </div>
          )}
        </>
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
