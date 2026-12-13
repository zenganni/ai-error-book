import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState } from '../../components/common/States'
import PaperCanvas from '../../components/paper/PaperCanvas'
import { sliceImage } from '../../utils/paper'
import { validateImage, readAsDataURL, compressImage } from '../../utils/image'

/**
 * D19 试卷 OCR 工作台
 * - 上传试卷图片 → 识别文字与题框（Canvas 叠加展示）
 * - 调框：滚轮缩放、拖拽平移、点击选中、Delete 删除、双击空白补画、框内文字编辑
 * - 双切片：每个题框生成「原题切片」与「遮罩空白切片」
 * - 逐片分析 → 确认 / 跳过 / 编辑 → 收藏到指定错题本
 */
export default function OCR() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const inputRef = useRef()

  const [session, setSession] = useState(() => store.getSheetSessions('OCR')[0] || null)
  const [pageIndex, setPageIndex] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [tab, setTab] = useState('box') // box | mask | slices
  const [brushSize, setBrushSize] = useState(24)
  const [busy, setBusy] = useState(false)
  const [slices, setSlices] = useState([])
  const [sliceIndex, setSliceIndex] = useState(0)
  const [edited, setEdited] = useState({ stem: '', answer: '', analysis: '' })
  const [notebookId, setNotebookId] = useState('')
  const [confirmNew, setConfirmNew] = useState(false)
  /** 框内题干逐字编辑：草稿留在本地，失焦才提交 E56，避免每次击键一个请求 */
  const [draft, setDraft] = useState({})

  const notebooks = store.getNotebooks()

  const reload = () => setSession(session ? { ...store.getSheetSession(session.id) } : null)
  useEffect(() => { reload() }, [session?.id])

  const page = session?.pages[pageIndex]
  const pageQuestions = useMemo(
    () => (session && page ? session.questions.filter((q) => q.pageId === page.id) : []),
    [session, page],
  )
  const currentSlice = slices[sliceIndex]

  useEffect(() => {
    if (currentSlice) setEdited({ stem: currentSlice.stem, answer: currentSlice.answer, analysis: currentSlice.analysis })
  }, [sliceIndex, currentSlice?.id])

  const fail = (e) => toast.error(e?.message || String(e))

  const uploadImages = async (files) => {
    const list = Array.from(files || [])
    if (!list.length) return
    setBusy(true)
    try {
      let s = session
      if (!s) {
        s = await store.createSheetSession({ source: 'OCR', title: `${t('ocr.title')} · ${new Date().toLocaleDateString()}` })
      }
      const pages = []
      for (const f of list) {
        const err = validateImage(f)
        if (err) {
          toast.error(`${f.name}：${err}`)
          continue
        }
        const raw = await readAsDataURL(f)
        const { dataUrl } = await compressImage(raw)
        pages.push({ label: f.name, url: dataUrl, size: `${Math.round(f.size / 1024)} KB` })
      }
      if (!pages.length) return
      // E09 上传页图 → E50 绑页 → E52 拆题
      await store.addSheetPages(s.id, pages)
      const updated = await store.analyzeSheetSession(s.id)
      setSession({ ...updated })
      setPageIndex(0)
      toast.success(t('ocr.detected', { count: updated.questions.length }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const handleBoxChange = (id, box) => { store.updateSheetQuestion(session.id, id, { box }).then(reload).catch(fail) }
  const handleAddBox = async (box) => {
    try {
      const q = await store.addSheetQuestion(session.id, { pageId: page.id, box })
      setSelectedId(q.id)
      reload()
    } catch (e) { fail(e) }
  }
  const handleDeleteBox = async (id) => {
    try { await store.removeSheetQuestion(session.id, id) } catch (e) { return fail(e) }
    setSelectedId(null)
    reload()
  }
  const maskCommit = (id, dataUrl) => { store.updateSheetQuestion(session.id, id, { mask: dataUrl }).catch(fail) }

  const commitStem = async (id) => {
    const value = draft[id]
    if (value === undefined || value === (session.questions.find((q) => q.id === id)?.stem || '')) return
    setDraft((d) => { const next = { ...d }; delete next[id]; return next })
    try {
      await store.updateSheetQuestion(session.id, id, { stem: value })
      reload()
    } catch (e) { fail(e) }
  }

  /** 双切片：原题切片 + 遮罩空白切片（E54 落服务端路径，画布切片仍按当前题框实时生成） */
  const makeSlices = async () => {
    if (!session) return
    setBusy(true)
    try {
      const out = []
      for (const q of session.questions) {
        const p = session.pages.find((x) => x.id === q.pageId)
        try { await store.sliceSheetQuestion(session.id, q.id) } catch (e) { /* 补画的框（G-05）服务端没有，跳过持久化 */ }
        if (p?.url) {
          const original = await sliceImage(p.url, q.box, { scale: 1 })
          const masked = await sliceImage(p.url, q.box, { maskUrl: q.mask || null, blank: true, scale: 1 })
          out.push({ ...q, original, masked })
        } else {
          // 无原图（示例数据）：使用合成试卷切片
          const fake = await renderFakeSlice(q)
          out.push({ ...q, original: fake, masked: fake })
        }
      }
      if (!out.length) { toast.error(t('ocr.noBox')); return }
      setSlices(out)
      setSliceIndex(0)
      setTab('slices')
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  /** 无原图时合成一张题卡切片，保证流程可演示 */
  const renderFakeSlice = (q) =>
    new Promise((resolve) => {
      const canvas = document.createElement('canvas')
      canvas.width = 720
      canvas.height = 260
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.strokeStyle = '#e2e8f0'
      ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2)
      ctx.fillStyle = '#1e293b'
      ctx.font = '600 24px "PingFang SC","Microsoft YaHei",sans-serif'
      ctx.fillText(`${q.no}.`, 28, 52)
      ctx.font = '20px "PingFang SC","Microsoft YaHei",sans-serif'
      ctx.fillStyle = '#475569'
      wrapText(ctx, q.stem || '（待识别）', 66, 52, canvas.width - 100, 30, 3)
      ctx.strokeStyle = '#2b4bb5'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(66, 180)
      for (let i = 0; i < 12; i++) ctx.lineTo(66 + i * 26, 180 + (i % 2 ? -8 : 8))
      ctx.stroke()
      resolve(canvas.toDataURL('image/png'))
    })

  const analyzeSlice = async () => {
    if (!currentSlice || busy) return
    setBusy(true)
    try {
      const q = await store.analyzeSheetQuestion(session.id, currentSlice.id)
      setEdited({ stem: q.stem, answer: q.answer, analysis: q.analysis })
      setSlices((prev) => prev.map((s) => (s.id === q.id ? { ...s, stem: q.stem, answer: q.answer, analysis: q.analysis, status: q.status } : s)))
      reload()
      toast.success(t('ocr.analyzed'))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const collectSlice = async () => {
    if (!notebookId) {
      toast.error(t('ocr.needNotebook'))
      return
    }
    if (!edited.stem?.trim()) {
      toast.error(t('ocr.needStem'))
      return
    }
    if (busy) return
    setBusy(true)
    try {
      // E56 校对保存 → E57 单题入库
      await store.verifySheetQuestion(session.id, currentSlice.id, edited)
      const { created } = await store.confirmSheetSession(session.id, Number(notebookId), [currentSlice.id])
      if (!created) {
        toast.error(t('paper.nothingToImport'))
        return
      }
      const nb = notebooks.find((n) => n.id === Number(notebookId))
      toast.success(t('ocr.collected', { notebook: nb?.name || '' }))
      setSlices((prev) => prev.map((s) => (s.id === currentSlice.id ? { ...s, collected: true } : s)))
      reload()
      if (sliceIndex < slices.length - 1) setSliceIndex(sliceIndex + 1)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const skipSlice = () => {
    if (sliceIndex < slices.length - 1) setSliceIndex(sliceIndex + 1)
  }

  const startNewSession = () => {
    setSession(null)
    setSlices([])
    setSelectedId(null)
    setConfirmNew(false)
    toast.info(t('ocr.newSessionHint'))
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('ocr.title')}</h1>
          <p className="mt-3 text-[12px] text-sub">{t('ocr.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => inputRef.current?.click()} disabled={busy} className="h-10 rounded-lg bg-primary px-4 text-[13px] text-white hover:opacity-90 disabled:opacity-60">
            {busy ? t('ocr.recognizing') : t('ocr.uploadImage')}
          </button>
          {session && (
            <button onClick={() => setConfirmNew(true)} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">{t('ocr.newSession')}</button>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => { uploadImages(e.target.files); e.target.value = '' }}
      />

      {!session ? (
        <EmptyState icon="🔍" title={t('ocr.noSession')} desc={t('ocr.noSessionDesc')} action={t('ocr.uploadImage')} onAction={() => inputRef.current?.click()} />
      ) : (
        <>
          {/* 页签 */}
          {session.pages.length > 1 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {session.pages.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => { setPageIndex(i); setSelectedId(null) }}
                  className={`h-9 rounded-lg border px-4 text-[12px] ${i === pageIndex ? 'border-primary bg-upload text-primaryDark' : 'border-line bg-surface text-ink hover:bg-canvas'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {/* 模式 */}
          <div className="mt-4 inline-flex flex-wrap rounded-lg border border-line bg-surface p-0.5">
            {[
              { key: 'box', label: t('ocr.tabBox') },
              { key: 'mask', label: t('upload.maskTitle') },
              { key: 'slices', label: t('ocr.tabSlices') },
            ].map((m) => (
              <button
                key={m.key}
                onClick={() => { setTab(m.key); if (m.key === 'mask' && !selectedId) setSelectedId(pageQuestions[0]?.id ?? null) }}
                className={`h-8 rounded-md px-3 text-[12px] ${tab === m.key ? 'bg-upload text-primaryDark' : 'text-sub hover:text-ink'}`}
              >
                {m.label}
              </button>
            ))}
            {tab === 'slices' && (
              <button onClick={makeSlices} disabled={busy} className="ml-2 h-8 rounded-md bg-primary px-3 text-[12px] text-white hover:opacity-90 disabled:opacity-60">
                {busy ? t('common.processing') : t('ocr.makeSlices')}
              </button>
            )}
          </div>

          {tab === 'slices' ? (
            /* 切片轮播 */
            slices.length === 0 ? (
              <EmptyState icon="✂️" title={t('ocr.noSlices')} desc={t('ocr.noSlicesDesc')} action={t('ocr.makeSlices')} onAction={makeSlices} />
            ) : (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[13px] text-ink">{t('ocr.sliceTotal', { current: sliceIndex + 1, total: slices.length })}</span>
                  <div className="h-2 flex-1 min-w-[160px] overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((sliceIndex + 1) / slices.length) * 100}%` }} />
                  </div>
                  <span className="text-[12px] text-sub">{t('ocr.collectedCount', { count: slices.filter((s) => s.collected).length })}</span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-lg12 border border-line bg-surface p-4">
                    <span className="text-[12px] text-sub">{t('ocr.originalSlice')}</span>
                    {currentSlice.original && <img src={currentSlice.original} alt="slice" className="mt-3 w-full rounded" />}
                    {currentSlice.mask && (
                      <>
                        <span className="mt-4 block text-[12px] text-sub">{t('ocr.maskedSlice')}</span>
                        <div className="mt-2 rounded bg-muted p-2 text-[11px] text-primaryDark">{t('ocr.maskAppliedHint')}</div>
                      </>
                    )}
                    {currentSlice.collected && <div className="mt-3 rounded bg-successBg px-3 py-2 text-[12px] text-success">{t('ocr.alreadyCollected')}</div>}
                  </div>

                  <div className="rounded-lg12 border border-line bg-surface p-4">
                    <span className="text-[12px] text-sub">{t('ocr.editSlice')}</span>
                    <div className="mt-3 space-y-3">
                      <div>
                        <label className="text-[12px] text-sub">{t('ocr.stem')}</label>
                        <textarea value={edited.stem} onChange={(e) => setEdited({ ...edited, stem: e.target.value })} className="mt-1.5 min-h-[80px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary" />
                      </div>
                      <div>
                        <label className="text-[12px] text-sub">{t('ocr.answer')}</label>
                        <textarea value={edited.answer} onChange={(e) => setEdited({ ...edited, answer: e.target.value })} className="mt-1.5 min-h-[56px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary" />
                      </div>
                      <div>
                        <label className="text-[12px] text-sub">{t('ocr.analysis')}</label>
                        <textarea value={edited.analysis} onChange={(e) => setEdited({ ...edited, analysis: e.target.value })} className="mt-1.5 min-h-[80px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary" />
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button onClick={analyzeSlice} disabled={busy} className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas disabled:opacity-60">{t('ocr.reAnalyze')}</button>
                      <button onClick={skipSlice} disabled={sliceIndex >= slices.length - 1} className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas disabled:opacity-40">{t('ocr.skipSlice')}</button>
                      <button onClick={() => { setTab('box'); setSelectedId(currentSlice.id) }} className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas">{t('ocr.goAdjust')}</button>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-lg12 border border-line bg-surface p-4">
                  <div className="min-w-[220px]">
                    <label className="text-[12px] text-sub">{t('upload.targetNotebook')}</label>
                    <select value={notebookId} onChange={(e) => setNotebookId(e.target.value)} className="mt-2 h-[38px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none focus:border-primary">
                      <option value="">{t('upload.selectNotebook')}</option>
                      {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setSliceIndex((i) => Math.max(0, i - 1))} disabled={sliceIndex === 0} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas disabled:opacity-40">{t('common.prev')}</button>
                    <button onClick={() => setSliceIndex((i) => Math.min(slices.length - 1, i + 1))} disabled={sliceIndex >= slices.length - 1} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas disabled:opacity-40">{t('common.next')}</button>
                    <button onClick={collectSlice} disabled={busy} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-60">{busy ? t('common.processing') : t('ocr.confirmCollect')}</button>
                  </div>
                </div>
              </div>
            )
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div>
                <PaperCanvas
                  imageUrl={page?.url}
                  questions={pageQuestions}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onBoxChange={handleBoxChange}
                  onAddBox={handleAddBox}
                  onDeleteBox={handleDeleteBox}
                  mode={tab === 'mask' ? 'mask' : 'box'}
                  brushSize={brushSize}
                  onBrushSize={setBrushSize}
                  maskUrlOf={(id) => session.questions.find((q) => q.id === id)?.mask}
                  onMaskCommit={maskCommit}
                />
                <p className="mt-2 text-[11px] text-sub">{tab === 'mask' ? t('upload.maskHint') : t('ocr.addBoxHint')}</p>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[13px] text-ink">{t('ocr.boxList')}</span>
                  <span className="text-[12px] text-sub">{t('common.count', { count: pageQuestions.length })}</span>
                </div>
                <div className="mt-3 flex max-h-[560px] flex-col gap-2 overflow-auto pr-1">
                  {pageQuestions.map((q) => (
                    <div key={q.id} className={`rounded-lg border p-3 ${q.id === selectedId ? 'border-primary bg-upload' : 'border-line bg-surface'}`}>
                      <div className="flex items-center justify-between">
                        <button onClick={() => setSelectedId(q.id)} className="text-[12px] text-sub">{t('paper.question', { no: q.no })}</button>
                        {q.mask && <span className="rounded bg-tagPink px-1.5 text-[10px] text-primaryDark">{t('upload.maskTitle')}</span>}
                      </div>
                      <textarea
                        value={draft[q.id] ?? q.stem}
                        onChange={(e) => setDraft((d) => ({ ...d, [q.id]: e.target.value }))}
                        onBlur={() => commitStem(q.id)}
                        className="mt-2 min-h-[54px] w-full rounded border border-line bg-canvas p-2 text-[12px] outline-none focus:border-primary"
                        placeholder={t('ocr.editSlice')}
                      />
                    </div>
                  ))}
                  {pageQuestions.length === 0 && <EmptyState icon="🔲" title={t('ocr.noBox')} desc={t('ocr.noBoxDesc')} />}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.backToWorkbench')}</button>
        {session && (
          <button onClick={() => navigate(`/student/paper/proofread?session=${session.id}`)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('paper.nextProofread')}</button>
        )}
      </div>

      <ConfirmDialog
        open={confirmNew}
        title={t('ocr.newSessionTitle')}
        description={t('ocr.newSessionDesc')}
        confirmText={t('ocr.newSession')}
        onConfirm={startNewSession}
        onCancel={() => setConfirmNew(false)}
      />
    </div>
  )
}

/** 简单按字数折行绘制 */
function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const chars = String(text).split('')
  let line = ''
  let lines = 0
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i]
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight)
      lines++
      line = chars[i]
      if (lines >= maxLines) return
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, x, y + lines * lineHeight)
}
