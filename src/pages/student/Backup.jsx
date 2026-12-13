import { useEffect, useState, useCallback } from 'react'
import { dataApi } from '../../api'
import { useToast } from '../../components/common/Toast'
import { PageState, EmptyState } from '../../components/common/States'

/**
 * D33 数据导入导出与任务（对接后端 /api/exports 与 /api/imports）
 */
export default function Backup() {
  const toast = useToast()
  const [tasks, setTasks] = useState([])
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importFileId, setImportFileId] = useState('')
  const [precheckResult, setPrecheckResult] = useState(null)
  const [confirmMode, setConfirmMode] = useState('SKIP')
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const res = await dataApi.listExports(1, 20)
      setTasks(res.items || [])
    } catch (e) {
      console.error('加载任务列表失败', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const handleExport = async (type) => {
    setExporting(true)
    try {
      await dataApi.createExport(type)
      toast.success('导出任务已创建')
      refresh()
    } catch (e) {
      toast.error(e.message || '导出失败')
    } finally {
      setExporting(false)
    }
  }

  const handleDownload = async (taskId, name) => {
    try {
      const res = await fetch(`/api/exports/${taskId}/download`, { credentials: 'include' })
      if (!res.ok) throw new Error('下载失败')
      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name || `export-${taskId}.json`
      a.click()
      window.URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(e.message || '下载失败')
    }
  }

  const handlePrecheck = async () => {
    if (!importFileId.trim()) {
      toast.error('请输入导入文件 ID')
      return
    }
    setImporting(true)
    try {
      const res = await dataApi.precheck(importFileId.trim())
      setPrecheckResult(res)
    } catch (e) {
      toast.error(e.message || '预检失败')
      setPrecheckResult(null)
    } finally {
      setImporting(false)
    }
  }

  const handleConfirmImport = async () => {
    if (!precheckResult?.importToken) return
    setImporting(true)
    try {
      const res = await dataApi.confirmImport(precheckResult.importToken, confirmMode)
      toast.success(`导入完成：新增 ${res.imported?.entries || 0} 题，跳过 ${res.skipped || 0} 题`)
      setPrecheckResult(null)
      setImportFileId('')
      refresh()
    } catch (e) {
      toast.error(e.message || '导入失败')
    } finally {
      setImporting(false)
    }
  }

  if (loading) return <PageState loading />

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">数据备份与恢复</h1>
      <p className="mt-3 text-[12px] text-sub">导出学习数据，或从备份文件恢复。</p>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 导出 */}
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="text-[15px] font-semibold text-ink">导出数据</div>
          <p className="mt-2 text-[12px] text-sub">支持 JSON / Markdown 格式导出。</p>
          <div className="mt-4 flex gap-2">
            <button onClick={() => handleExport('EXPORT_JSON')} disabled={exporting} className="h-9 rounded-lg bg-primary px-4 text-sm text-white hover:opacity-90 disabled:opacity-60">JSON</button>
            <button onClick={() => handleExport('EXPORT_MD')} disabled={exporting} className="h-9 rounded-lg border border-line bg-surface px-4 text-sm text-ink hover:bg-canvas disabled:opacity-60">Markdown</button>
            <button onClick={() => handleExport('EXPORT_PRACTICE')} disabled={exporting} className="h-9 rounded-lg border border-line bg-surface px-4 text-sm text-ink hover:bg-canvas disabled:opacity-60">练习记录</button>
          </div>
          {exporting && <div className="mt-3 text-xs text-sub">正在生成导出文件…</div>}
        </div>

        {/* 导入 */}
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="text-[15px] font-semibold text-ink">导入数据</div>
          <p className="mt-2 text-[12px] text-sub">通过上传接口获取文件 ID 后，进行预检与确认导入。</p>
          <div className="mt-4">
            <input
              value={importFileId}
              onChange={(e) => setImportFileId(e.target.value)}
              className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none"
              placeholder="导入文件 ID（经 /api/uploads 上传 JSON 后获得）"
            />
            <button onClick={handlePrecheck} disabled={importing} className="mt-3 h-9 rounded-lg bg-primary px-4 text-sm text-white hover:opacity-90 disabled:opacity-60">预检</button>
          </div>

          {precheckResult && (
            <div className="mt-4 rounded-lg bg-canvas p-4 text-xs text-sub">
              <div>版本：{precheckResult.version}，兼容：{precheckResult.compatible ? '是' : '否'}</div>
              <div className="mt-2">冲突：{precheckResult.conflicts?.length || 0} 个，共 {precheckResult.counts?.entries || 0} 题</div>
              <div className="mt-3 flex gap-2">
                <select value={confirmMode} onChange={(e) => setConfirmMode(e.target.value)} className="h-9 rounded-md border border-line bg-surface px-2 text-xs">
                  <option value="SKIP">跳过冲突</option>
                  <option value="CREATE_ALL">全部新建</option>
                </select>
                <button onClick={handleConfirmImport} disabled={importing} className="h-9 rounded-lg bg-primary px-4 text-xs text-white hover:opacity-90 disabled:opacity-60">确认导入</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 任务列表 */}
      <div className="mt-6 rounded-lg border border-line bg-surface p-6">
        <div className="text-[15px] font-semibold text-ink">最近任务</div>
        {tasks.length === 0 ? (
          <EmptyState icon="📦" title="暂无任务" desc="创建导出或导入任务后显示在这里" />
        ) : (
          <div className="mt-4 space-y-3">
            {tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-line bg-canvas p-4">
                <div>
                  <div className="text-sm font-medium text-ink">{t.type}</div>
                  <div className="mt-1 text-xs text-sub">{t.status} · {t.createdAt?.slice(0, 19).replace('T', ' ')}</div>
                </div>
                {t.status === 'DONE' && t.artifactName && (
                  <button onClick={() => handleDownload(t.id, t.artifactName)} className="h-8 rounded-lg bg-primary px-3 text-xs text-white hover:opacity-90">下载</button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
