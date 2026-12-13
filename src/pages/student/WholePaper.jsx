import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState } from '../../components/common/States'
import { validateImage, readAsDataURL, compressImage, formatBytes } from '../../utils/image'

/**
 * D14 整卷上传与历史会话
 * - 多图批量上传，按文件名自动排序（保证页序与扫描顺序一致）
 * - 创建整卷会话，支持中途退出 30 天内恢复
 * - 会话列表展示未完成卷，可继续 / 删除
 * 会话数据由 E45–E52 落服务端，前端不再本地清理（服务端 30 天回收任务仍缺，见设计方案 G-15）。
 */
export default function WholePaper() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const inputRef = useRef()

  const [pages, setPages] = useState([])
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [sessions, setSessions] = useState(() => store.getSheetSessions('SHEET'))

  const refresh = () => setSessions(store.getSheetSessions('SHEET'))

  const addFiles = async (files) => {
    const list = Array.from(files || [])
    if (!list.length) return
    const sorted = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true }))
    setBusy(true)
    try {
      const added = []
      for (const f of sorted) {
        const err = validateImage(f)
        if (err) {
          toast.error(`${f.name}：${err}`)
          continue
        }
        const raw = await readAsDataURL(f)
        const { dataUrl } = await compressImage(raw)
        added.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, label: f.name, sizeText: formatBytes(f.size), url: dataUrl })
      }
      setPages((prev) => [...prev, ...added])
    } finally {
      setBusy(false)
    }
  }

  const move = (index, dir) => {
    setPages((prev) => {
      const to = index + dir
      if (to < 0 || to >= prev.length) return prev
      const next = prev.slice()
      const [item] = next.splice(index, 1)
      next.splice(to, 0, item)
      return next
    })
  }

  const removePage = (id) => setPages((prev) => prev.filter((p) => p.id !== id))

  const startRecognize = async () => {
    if (!pages.length) {
      toast.error(t('paper.needPages'))
      return
    }
    if (busy) return
    setBusy(true)
    try {
      // E45 建会话 → E09/E50 绑页 → E52 拆题
      const session = await store.createSheetSession({ source: 'SHEET', title: `${t('paper.title')} · ${new Date().toLocaleDateString()}` })
      await store.addSheetPages(session.id, pages.map((p, i) => ({ label: t('paper.pageNo', { no: i + 1 }), size: p.sizeText, url: p.url })))
      const analyzed = await store.analyzeSheetSession(session.id)
      toast.success(t('paper.recognized', { count: analyzed.questions.length }))
      navigate(`/student/paper/split?session=${session.id}`)
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  const resume = (s) => navigate(`/student/paper/split?session=${s.id}`)

  const removeSession = async (id) => {
    try {
      await store.deleteSheetSession(id)
      toast.success(t('paper.sessionRemoved'))
    } catch (e) {
      toast.error(e?.message || String(e))
    }
    setConfirm(null)
    refresh()
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('paper.title')}</h1>
      <p className="mt-3 text-[12px] text-sub">{t('paper.subtitle')}</p>

      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}
        className="mt-4 flex min-h-[180px] cursor-pointer items-center justify-center rounded-lg12 border-2 border-dashed border-line bg-canvas text-center hover:border-primary md:max-w-3xl"
      >
        <div>
          <div className="text-[16px] font-semibold text-ink">{busy ? t('common.processing') : t('paper.uploadPages')}</div>
          <p className="mt-3 text-[12px] text-sub">{t('paper.uploadPagesHint')}</p>
          <p className="mt-1 text-[12px] text-sub">{t('paper.autoSortHint')}</p>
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

      {pages.length > 0 && (
        <>
          <div className="mt-6 text-[13px] text-ink">{t('paper.pageOrder')} · {t('common.pages', { count: pages.length })}</div>
          <div className="mt-3 flex flex-col gap-2 md:max-w-3xl">
            {pages.map((p, i) => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-muted text-[12px] text-ink">{i + 1}</span>
                  <img src={p.url} alt={p.label} className="h-12 w-12 flex-shrink-0 rounded object-cover" />
                  <span className="truncate text-[13px] text-ink">{p.label}</span>
                  <span className="flex-shrink-0 text-[12px] text-sub">{p.sizeText}</span>
                </div>
                <div className="flex flex-shrink-0 gap-1.5">
                  <button onClick={() => move(i, -1)} disabled={i === 0} className="h-8 w-8 rounded-md border border-line text-[12px] text-ink hover:bg-canvas disabled:opacity-40" aria-label={t('paper.moveUp')}>↑</button>
                  <button onClick={() => move(i, 1)} disabled={i === pages.length - 1} className="h-8 w-8 rounded-md border border-line text-[12px] text-ink hover:bg-canvas disabled:opacity-40" aria-label={t('paper.moveDown')}>↓</button>
                  <button onClick={() => removePage(p.id)} className="h-8 rounded-md border border-line px-2.5 text-[12px] text-ink hover:bg-canvas">{t('common.delete')}</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* 历史会话（30 天内可恢复） */}
      <h2 className="mt-8 text-[17px] font-semibold text-ink">{t('paper.lastSessions')}</h2>
      <p className="mt-2 text-[12px] text-sub">{t('paper.sessionTtl')}</p>
      {sessions.length === 0 ? (
        <EmptyState icon="🗂️" title={t('paper.noSession')} desc={t('paper.noSessionDesc')} />
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-col rounded-lg12 border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-semibold text-ink">{s.title}</span>
                  <span className={`flex h-[22px] items-center rounded-md px-2 text-[11px] ${s.status === '已完成' ? 'bg-successBg text-success' : 'bg-upload text-primaryDark'}`}>{s.status}</span>
                </div>
                <div className="mt-2 text-[12px] text-sub">
                  {t('common.pages', { count: s.pages.length })} · {t('common.items', { count: s.questions.length })} · {t('paper.updatedAt', { time: s.updatedAt })}
                </div>
                <div className="mt-1 text-[11px] text-sub">{t('paper.expiresAt', { time: s.expiresAt })}</div>
              </div>
              <div className="mt-3 flex gap-2 sm:mt-0">
                <button onClick={() => resume(s)} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('paper.resume')}</button>
                <button onClick={() => setConfirm(s)} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">{t('common.delete')}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.backToWorkbench')}</button>
        <button onClick={startRecognize} disabled={!pages.length || busy} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-50">
          {busy ? t('common.processing') : t('paper.startRecognize')}
        </button>
      </div>

      <ConfirmDialog
        open={!!confirm}
        title={t('paper.removeSessionTitle')}
        description={t('paper.removeSessionDesc', { title: confirm?.title })}
        danger
        confirmText={t('common.delete')}
        onConfirm={() => removeSession(confirm.id)}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
