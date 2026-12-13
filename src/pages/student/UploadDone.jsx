import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useUpload } from '../../context/UploadContext'

/**
 * D12 入库成功
 * - 单题流程：展示入库结果与复习计划提示
 * - 批量流程：标记当前张已完成，自动指向下一张待处理图片（逐张 裁剪→分析→校对）
 */
export default function UploadDone() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { batch, notebookId, update } = useUpload()
  const [advanced, setAdvanced] = useState(null)

  // 批量场景：把当前张标记完成，并算出下一张
  useEffect(() => {
    if (!batch?.items?.length) return
    const items = batch.items.map((it, i) => (i === batch.cursor ? { ...it, status: '已完成' } : it))
    const nextIdx = items.findIndex((it) => it.status === '待处理')
    const next = { ...batch, items, cursor: nextIdx >= 0 ? nextIdx : batch.cursor }
    update({ batch: next })
    setAdvanced(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pendingCount = useMemo(
    () => (advanced?.items || []).filter((it) => it.status === '待处理').length,
    [advanced],
  )
  const doneCount = useMemo(
    () => (advanced?.items || []).filter((it) => it.status === '已完成' || it.status === '已跳过').length,
    [advanced],
  )

  const continueBatch = () => {
    const idx = advanced.items.findIndex((it) => it.status === '待处理')
    if (idx < 0) return
    update({
      notebookId: batch.notebookId,
      imageData: advanced.items[idx].url,
      fileName: advanced.items[idx].name,
      batch: { ...advanced, cursor: idx },
    })
    navigate('/student/upload/crop')
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('upload.doneTitle')}</h1>
      <div className="mt-12 flex flex-col items-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-successBg text-3xl text-success">✓</div>
        <p className="mt-6 text-[17px] font-semibold text-ink">{t('upload.doneMessage')}</p>
        <p className="mt-3 text-[12px] text-sub">{t('upload.donePlan')}</p>

        {advanced && (
          <div className="mt-6 w-full max-w-md rounded-lg12 border border-line bg-surface p-5">
            <div className="flex items-center justify-between text-[12px] text-sub">
              <span>{t('upload.progress', { done: doneCount, total: advanced.items.length })}</span>
              <span>{t('upload.remaining', { count: pendingCount })}</span>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${advanced.items.length ? (doneCount / advanced.items.length) * 100 : 0}%` }} />
            </div>
            {pendingCount > 0 && (
              <p className="mt-3 text-[12px] text-ink">{t('upload.batchNextHint', { count: pendingCount })}</p>
            )}
          </div>
        )}

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button onClick={() => navigate('/student/upload')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">
            {t('upload.continueAdd')}
          </button>
          {advanced ? (
            <>
              {pendingCount > 0 ? (
                <button onClick={continueBatch} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">
                  {t('upload.continueBatch')}
                </button>
              ) : (
                <button onClick={() => navigate('/student/batch-upload')} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">
                  {t('upload.batchFinished')}
                </button>
              )}
              <button onClick={() => navigate(`/student/notebook/${batch.notebookId || 1}`)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">
                {t('upload.viewNotebook')}
              </button>
            </>
          ) : (
            <button onClick={() => navigate(`/student/notebook/${notebookId || 1}`)} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">
              {t('upload.viewNotebook')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
