import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { notebookApi } from '../../api'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState, PageState } from '../../components/common/States'

/**
 * D04 我的错题本
 * - 对接后端 GET /api/notebooks
 * - 关键词搜索（q 参数）
 * - 新建 / 重命名 / 删除（非空 409）
 */
export default function NotebookList() {
  const navigate = useNavigate()
  const toast = useToast()
  const [list, setList] = useState([])
  const [keyword, setKeyword] = useState('')
  const [confirm, setConfirm] = useState(null) // { id, name, count }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await notebookApi.list({ q: keyword || undefined, pageSize: 100 })
      setList(res.items || [])
    } catch (e) {
      setError(e.message || '加载失败')
    } finally {
      setLoading(false)
    }
  }, [keyword])

  useEffect(() => { refresh() }, [refresh])

  const filtered = list.filter((n) =>
    n.name.toLowerCase().includes(keyword.toLowerCase()) ||
    (n.description || '').toLowerCase().includes(keyword.toLowerCase())
  )

  const handleDelete = async () => {
    try {
      await notebookApi.remove(confirm.id)
      toast.success(`已删除错题本「${confirm.name}」`)
      setConfirm(null)
      refresh()
    } catch (e) {
      toast.error(e.message || '删除失败')
      setConfirm(null)
    }
  }

  const handleRename = async (id, oldName) => {
    const name = window.prompt('请输入新的错题本名称', oldName)
    if (!name || name === oldName) return
    try {
      await notebookApi.rename(id, name.trim())
      toast.success('重命名成功')
      refresh()
    } catch (e) {
      toast.error(e.message || '重命名失败')
    }
  }

  if (loading && list.length === 0) return <PageState loading />

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">我的错题本</h1>
          <p className="mt-3 text-xs text-sub">把知识分门别类，也给进步留下轨迹。</p>
        </div>
        <button onClick={() => navigate('/student/notebook/new')} className="flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">
          新建错题本
        </button>
      </div>

      <div className="mt-4">
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary md:w-[390px]"
          placeholder="搜索错题本名称"
        />
      </div>

      <div className="mt-3 text-xs text-sub">共 {filtered.length} 本</div>

      {error ? (
        <div className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-600">{error}</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="📚"
          title={keyword ? '没有匹配的错题本' : '还没有错题本'}
          desc={keyword ? '换个关键词试试' : '创建第一本错题本，开始整理你的错题'}
          action="新建错题本"
          onAction={() => navigate('/student/notebook/new')}
        />
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((nb) => (
            <div key={nb.id} className="rounded-xl border border-line bg-surface p-6">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-3 w-3 rounded-full" style={{ background: nb.color || '#3b82f6' }} />
                  <h3 className="text-base font-semibold text-ink">{nb.name}</h3>
                </div>
              </div>
              <p className="mt-2 text-xs text-sub line-clamp-1">{nb.description || '暂无描述'}</p>
              <p className="mt-3 text-base text-ink">{nb.entryCount || 0} 道错题</p>
              <p className="mt-1 text-[11px] text-sub">创建于 {nb.createdAt?.slice(0, 10) || '-'}</p>
              <div className="mt-5 flex gap-2">
                <button onClick={() => navigate(`/student/notebook/${nb.id}`)} className="flex h-9 flex-1 items-center justify-center rounded-lg bg-primary text-sm text-white hover:opacity-90">
                  打开
                </button>
                <button onClick={() => handleRename(nb.id, nb.name)} className="flex h-9 items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm text-ink hover:bg-canvas">
                  重命名
                </button>
                <button onClick={() => setConfirm({ id: nb.id, name: nb.name, count: nb.entryCount || 0 })} className="flex h-9 items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm text-ink hover:bg-canvas">
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.count > 0 ? '无法删除该错题本' : `删除错题本「${confirm?.name}」？`}
        description={confirm?.count > 0
          ? `本内仍有 ${confirm.count} 道错题。请先清空或转移题目，再删除错题本。`
          : '删除后不可恢复，确认要删除吗？'}
        confirmText={confirm?.count > 0 ? '查看本内题目' : '确认删除'}
        cancelText="返回列表"
        danger={confirm?.count === 0}
        onConfirm={() => confirm?.count > 0 ? (navigate(`/student/notebook/${confirm.id}`), setConfirm(null)) : handleDelete()}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
