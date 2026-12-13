import { useState, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useUpload } from '../../context/UploadContext'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'
import { validateImage, readAsDataURL, compressImage, formatBytes } from '../../utils/image'

/**
 * D13 多图批量录入
 * - 多图上传队列管理（含格式/大小校验、前端压缩）
 * - 逐张进入 裁剪 → 分析 → 校对 流程，显示进度 (3/10)
 * - 支持跳过 / 删除某张；全部完成后批量入库
 * 队列与游标持久化在 UploadContext（sessionStorage），刷新后可恢复。
 */
export default function BatchUpload() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const { batch, update, reset } = useUpload()
  const inputRef = useRef()

  const notebooks = store.getNotebooks()
  const [notebookId, setNotebookId] = useState(batch?.notebookId ? String(batch.notebookId) : '')
  const [queue, setQueue] = useState(batch?.items || [])
  const [busy, setBusy] = useState(false)

  const doneCount = useMemo(() => queue.filter((q) => q.status === '已完成' || q.status === '已跳过').length, [queue])
  const pending = queue.filter((q) => q.status === '待处理')

  const addFiles = async (files) => {
    const list = Array.from(files || [])
    if (!list.length) return
    const accepted = []
    for (const f of list) {
      const err = validateImage(f)
      if (err) {
        toast.error(`${f.name}：${err}`)
        continue
      }
      accepted.push(f)
    }
    if (!accepted.length) return
    setBusy(true)
    try {
      const items = []
      for (const f of accepted) {
        const raw = await readAsDataURL(f)
        const { dataUrl, before, after, compressed } = await compressImage(raw)
        items.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: f.name,
          size: f.size,
          sizeText: formatBytes(f.size),
          afterText: formatBytes(after),
          compressed,
          url: dataUrl,
          status: '待处理',
        })
        if (compressed) toast.info(`${f.name} 已压缩 ${formatBytes(before)} → ${formatBytes(after)}`)
      }
      setQueue((prev) => {
        const next = [...prev, ...items]
        update({ batch: { notebookId: notebookId ? Number(notebookId) : null, items: next, cursor: 0 } })
        return next
      })
    } finally {
      setBusy(false)
    }
  }

  const sync = (next) => {
    setQueue(next)
    update({ batch: { notebookId: notebookId ? Number(notebookId) : null, items: next, cursor: next.findIndex((x) => x.status === '待处理') } })
  }

  const setStatus = (id, status) => sync(queue.map((q) => (q.id === id ? { ...q, status } : q)))
  const removeItem = (id) => sync(queue.filter((q) => q.id !== id))
  const clearQueue = () => {
    sync([])
    reset()
  }

  const startProcess = () => {
    if (!notebookId) {
      toast.error(t('upload.needNotebook'))
      return
    }
    const next = queue.map((q) => (q.status === '待处理' || q.status === '已跳过' ? { ...q, status: '待处理' } : q))
    const first = next.find((q) => q.status === '待处理')
    if (!first) {
      toast.warning(t('upload.queueEmpty'))
      return
    }
    setQueue(next)
    update({
      notebookId: Number(notebookId),
      imageData: first.url,
      fileName: first.name,
      batch: { notebookId: Number(notebookId), items: next, cursor: next.indexOf(first) },
    })
    navigate('/student/upload/crop')
  }

  const statusClass = (s) =>
    s === '已完成' ? 'bg-successBg text-success'
      : s === '已跳过' ? 'bg-muted text-sub'
        : s === '处理中' ? 'bg-upload text-primaryDark'
          : 'bg-tagPink text-primaryDark'

  const statusText = (s) => t(`upload.status.${s}`, { defaultValue: s })

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('upload.batch')}</h1>
      <p className="mt-3 text-[12px] text-sub">{t('upload.batchSubtitle')}</p>

      {/* 目标错题本 */}
      <div className="mt-6 max-w-3xl">
        <div className="flex items-center justify-between">
          <label className="text-[12px] text-sub">{t('upload.targetNotebook')} *</label>
          <button onClick={() => navigate('/student/notebook/new')} className="text-[12px] text-primaryDark">+ {t('upload.newNotebook')}</button>
        </div>
        <select
          value={notebookId}
          onChange={(e) => setNotebookId(e.target.value)}
          className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none focus:border-primary"
        >
          <option value="">{t('upload.selectNotebook')}</option>
          {notebooks.map((n) => (
            <option key={n.id} value={n.id}>{n.name}（{t('common.items', { count: n.count })}）</option>
          ))}
        </select>
      </div>

      {/* 上传区 */}
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}
        className="mt-4 flex min-h-[180px] cursor-pointer items-center justify-center rounded-lg12 border-2 border-dashed border-line bg-canvas text-center hover:border-primary md:max-w-3xl"
      >
        <div>
          <div className="text-[16px] font-semibold text-ink">{busy ? t('common.processing') : t('upload.chooseMultiple')}</div>
          <p className="mt-3 text-[12px] text-sub">{t('upload.dropHint')}</p>
          <p className="mt-1 text-[12px] text-sub">{t('upload.formatHint')}</p>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => { addFiles(e.target.files); e.target.value = '' }}
      />

      {/* 队列 */}
      {queue.length === 0 ? (
        <EmptyState icon="🗂️" title={t('upload.queueEmpty')} desc={t('upload.queueEmptyDesc')} />
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[13px] text-ink">
              {t('upload.queue')} · {t('upload.progress', { done: doneCount, total: queue.length })}
            </div>
            <div className="flex gap-2">
              <button onClick={clearQueue} className="h-9 rounded-lg border border-line bg-surface px-4 text-[12px] text-ink hover:bg-canvas">{t('upload.clearQueue')}</button>
              <button onClick={() => inputRef.current?.click()} className="h-9 rounded-lg border border-line bg-surface px-4 text-[12px] text-ink hover:bg-canvas">+ {t('upload.addMore')}</button>
            </div>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${queue.length ? (doneCount / queue.length) * 100 : 0}%` }} />
          </div>

          <div className="mt-4 flex flex-col gap-3">
            {queue.map((img, i) => (
              <div key={img.id} className="flex items-center justify-between gap-3 rounded-lg12 border border-line bg-surface p-4">
                <div className="flex min-w-0 items-center gap-4">
                  <img src={img.url} alt={img.name} className="h-16 w-16 flex-shrink-0 rounded-md object-cover" />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] text-ink">{img.name}</div>
                    <div className="mt-1 text-[12px] text-sub">
                      {t('upload.order', { no: i + 1 })} · {img.compressed ? `${img.sizeText} → ${img.afterText}` : img.sizeText}
                    </div>
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                  <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${statusClass(img.status)}`}>
                    {statusText(img.status)}
                  </span>
                  {img.status === '待处理' && (
                    <button onClick={() => setStatus(img.id, '已跳过')} className="h-8 rounded-md border border-line px-2.5 text-[12px] text-ink hover:bg-canvas">
                      {t('upload.skip')}
                    </button>
                  )}
                  {img.status === '已跳过' && (
                    <button onClick={() => setStatus(img.id, '待处理')} className="h-8 rounded-md border border-line px-2.5 text-[12px] text-ink hover:bg-canvas">
                      {t('upload.restore')}
                    </button>
                  )}
                  <button onClick={() => removeItem(img.id)} className="h-8 rounded-md border border-line px-2.5 text-[12px] text-ink hover:bg-canvas">
                    {t('upload.remove')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.backToWorkbench')}</button>
        <div className="flex gap-3">
          {pending.length > 0 && queue.some((q) => q.status === '已完成') && (
            <button onClick={startProcess} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">
              {t('upload.continueProcess', { count: pending.length })}
            </button>
          )}
          <button
            onClick={startProcess}
            disabled={!queue.length || !pending.length}
            className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-50"
          >
            {t('upload.startProcess')}
          </button>
        </div>
      </div>
    </div>
  )
}
