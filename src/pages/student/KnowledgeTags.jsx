import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { tagApi } from '../../api'
import { useToast } from '../../components/common/Toast'
import { PageState } from '../../components/common/States'

/**
 * D23 九科知识点树 / D23B 自定义标签维护
 * - 对接后端 GET /api/tags
 * - 支持创建 / 删除自定义标签
 * - 标签自动补全（/tags/complete）
 */
export default function KnowledgeTags() {
  const navigate = useNavigate()
  const toast = useToast()
  const [tree, setTree] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeSubject, setActiveSubject] = useState('MATH')
  const [newTagName, setNewTagName] = useState('')
  const [newTagParent, setNewTagParent] = useState(null)
  const [suggestions, setSuggestions] = useState([])
  const [creating, setCreating] = useState(false)

  const fetchTags = useCallback(async () => {
    try {
      const res = await tagApi.list()
      setTree(res.items || [])
    } catch (e) {
      toast.error(e.message || '加载标签失败')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { fetchTags() }, [fetchTags])

  // 自动补全
  useEffect(() => {
    if (!newTagName.trim()) {
      setSuggestions([])
      return
    }
    const timer = setTimeout(async () => {
      try {
        const res = await tagApi.complete(newTagName)
        setSuggestions(res.items || [])
      } catch { setSuggestions([]) }
    }, 300)
    return () => clearTimeout(timer)
  }, [newTagName])

  const handleCreate = async () => {
    const name = newTagName.trim()
    if (!name) return
    setCreating(true)
    try {
      await tagApi.create({ name, parentId: newTagParent, subject: activeSubject })
      toast.success(`标签「${name}」创建成功`)
      setNewTagName('')
      setSuggestions([])
      fetchTags()
    } catch (e) {
      toast.error(e.message || '创建失败')
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async (tag) => {
    if (!window.confirm(`确定删除标签「${tag.name}」吗？`)) return
    try {
      await tagApi.remove(tag.id)
      toast.success('已删除')
      fetchTags()
    } catch (e) {
      toast.error(e.message || '删除失败')
    }
  }

  if (loading) return <PageState loading />

  const subjects = tree?.map((t) => ({ id: t.id, name: t.name, subject: t.subject })) || []
  const activeNode = tree?.find((t) => t.subject === activeSubject)

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">知识点与标签</h1>
      <p className="mt-3 text-[12px] text-sub">系统内置九科知识树，也可以维护自定义标签。</p>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 学科 */}
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="text-[15px] font-semibold text-ink">学科</div>
          <div className="mt-4 flex flex-wrap gap-2">
            {subjects.map((s) => (
              <button
                key={s.id}
                onClick={() => setActiveSubject(s.subject)}
                className={`flex h-9 items-center rounded-lg px-3 text-[13px] ${s.subject === activeSubject ? 'bg-primary text-white' : 'border border-line bg-surface text-ink hover:bg-canvas'}`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>

        {/* 知识树 */}
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="text-[15px] font-semibold text-ink">知识树</div>
          {activeNode?.children?.length ? (
            activeNode.children.map((node) => (
              <div key={node.id} className="mt-4">
                <div className="text-[13px] font-semibold text-ink">{node.name}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {node.children?.map((c) => (
                    <span key={c.id} className="flex h-[24px] items-center rounded-md bg-upload px-2 text-[11px] text-primaryDark">{c.name}</span>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <div className="mt-4 text-xs text-sub">暂无子节点</div>
          )}
        </div>

        {/* 自定义标签 */}
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="flex items-center justify-between">
            <div className="text-[15px] font-semibold text-ink">自定义标签</div>
          </div>
          <div className="mt-4">
            <input
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none"
              placeholder="输入新标签名"
            />
            {suggestions.length > 0 && (
              <div className="mt-1 rounded-md border border-line bg-surface p-2">
                {suggestions.slice(0, 5).map((s) => (
                  <button key={s.id} onClick={() => setNewTagName(s.name)} className="block w-full text-left text-xs text-sub hover:text-ink">
                    {s.name} {s.pinyin ? `(${s.pinyin})` : ''}
                  </button>
                ))}
              </div>
            )}
            <select
              value={newTagParent || ''}
              onChange={(e) => setNewTagParent(e.target.value || null)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none"
            >
              <option value="">作为一级标签</option>
              {activeNode?.children?.map((c) => <option key={c.id} value={c.id}>挂到「{c.name}」下</option>)}
            </select>
            <button
              onClick={handleCreate}
              disabled={creating || !newTagName.trim()}
              className="mt-3 h-9 w-full rounded-lg bg-primary text-sm text-white hover:opacity-90 disabled:opacity-60"
            >
              {creating ? '创建中…' : '新建标签'}
            </button>
          </div>

          {/* 标签列表（带频次） */}
          <div className="mt-6 space-y-2">
            <div className="text-xs text-sub">当前学科标签（含使用次数）</div>
            <div className="flex flex-wrap gap-2">
              {activeNode?.children?.map((t) => (
                <span key={t.id} className="flex h-[26px] items-center gap-1 rounded-md bg-tagPink px-2.5 text-[11px] text-ink">
                  {t.name}
                  <span className="text-[10px] text-sub">{t.entryCount}</span>
                  {t.scope === 'CUSTOM' && (
                    <button onClick={() => handleDelete(t)} className="ml-1 text-red-400 hover:text-red-600">×</button>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-end">
        <button onClick={() => navigate('/student')} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">完成</button>
      </div>
    </div>
  )
}
