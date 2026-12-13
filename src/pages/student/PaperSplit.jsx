import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'
import PaperCanvas from '../../components/paper/PaperCanvas'
import { sliceImage } from '../../utils/paper'

/**
 * D15 整卷拆题与勾选 / D16 裁切调整重切 / D17 手写遮罩
 * - 按页展示 AI 切分出的题框，勾选需要入库的题目（全选 / 反选）
 * - 题框可拖拽移动、四角缩放、双击空白补画、Delete 删除；确认后重新切片
 * - 遮罩模式涂抹手写笔迹，导出遮罩切片用于 AI 分析（防答案泄露）
 */
export default function PaperSplit() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const sessionId = Number(params.get('session')) || store.getSheetSessions('SHEET')[0]?.id

  const [session, setSession] = useState(() => (sessionId ? store.getSheetSession(sessionId) : null))
  const [pageIndex, setPageIndex] = useState(0)
  const [tab, setTab] = useState('select') // select | box | mask
  const [selectedId, setSelectedId] = useState(null)
  const [brushSize, setBrushSize] = useState(24)
  const [slices, setSlices] = useState(null)
  const [notebookId, setNotebookId] = useState('')
  const [busy, setBusy] = useState(false)

  const notebooks = store.getNotebooks()

  const reload = () => setSession(sessionId ? { ...store.getSheetSession(sessionId) } : null)
  useEffect(() => { reload() }, [sessionId])

  const page = session?.pages[pageIndex]
  const pageQuestions = useMemo(
    () => (session && page ? session.questions.filter((q) => q.pageId === page.id) : []),
    [session, page],
  )
  // 入库按整卷口径统计（跨页），与页头「已选」一致
  const selected = session ? session.questions.filter((q) => q.selected) : []

  if (!session) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <EmptyState icon="🗂️" title={t('paper.noSession')} desc={t('paper.noSessionDesc')} action={t('paper.title')} onAction={() => navigate('/student/whole-paper')} />
      </div>
    )
  }

  const toggleSelect = async (id, next, inputEl) => {
    const q = session.questions.find((x) => x.id === id)
    if (!q) return
    const target = next === undefined ? !q.selected : !!next
    if (target === !!q.selected) return
    try {
      await store.updateSheetQuestion(sessionId, id, { selected: target })
      reload()
    } catch (e) {
      // 写失败时 store 里仍是旧值，但复选框已被浏览器原生翻转过，
      // React 见「新旧渲染值相同」就不会回写 DOM，于是勾选外观与「已选 N 项」脱节（TC-364 / LQR-13）。
      if (inputEl) inputEl.checked = !!q.selected
      reload()
      toast.error(e?.message || String(e))
    }
  }

  /**
   * 批量勾选：只用一次读到的现状算目标值，跳过没有变化的题，逐条串行写。
   * 原来 Promise.all 并发打 N 个 PATCH，任一条失败会回滚整份快照、把其余成功的写覆盖回去；
   * 串行 + 跳空值让「已选 N 项」与勾选框始终来自同一份数据。
   */
  const setMany = async (resolveTarget) => {
    if (!page) return
    const targets = session.questions
      .filter((q) => q.pageId === page.id)
      .filter((q) => resolveTarget(q) !== !!q.selected)
      .map((q) => ({ id: q.id, target: resolveTarget(q) }))
    try {
      for (const { id, target } of targets) {
        await store.updateSheetQuestion(sessionId, id, { selected: target })
      }
    } catch (e) {
      toast.error(e?.message || String(e))
    }
    reload()
  }

  const setAll = (value) => setMany(() => !!value)
  const invert = () => setMany((q) => !q.selected)

  const handleBoxChange = (id, box) => {
    store.updateSheetQuestion(sessionId, id, { box })
      .then(reload)
      .catch((e) => toast.error(e?.message || String(e)))
  }

  const handleAddBox = async (box) => {
    try {
      const q = await store.addSheetQuestion(sessionId, { pageId: page.id, box })
      setSelectedId(q.id)
      reload()
      toast.info(t('paper.boxAdded', { no: q.no }))
    } catch (e) { toast.error(e?.message || String(e)) }
  }

  const handleDeleteBox = async (id) => {
    try {
      await store.removeSheetQuestion(sessionId, id)
    } catch (e) { return toast.error(e?.message || String(e)) }
    setSelectedId(null)
    reload()
    toast.success(t('paper.boxDeleted'))
  }

  const maskCommit = (id, dataUrl) => { store.updateSheetQuestion(sessionId, id, { mask: dataUrl }).catch((e) => toast.error(e?.message || String(e))) }

  /** 重新切片：E54 让服务端记录双切片路径，画布仍按当前题框实时裁切 */
  const reslice = async () => {
    if (!selectedId) {
      toast.error(t('paper.selectFirst'))
      return
    }
    const q = store.getSheetSession(sessionId).questions.find((x) => x.id === selectedId)
    const imageUrl = page?.url || null
    try {
      await store.sliceSheetQuestion(sessionId, selectedId)
    } catch (e) {
      // 补画的框（G-05）没有服务端身份，只做本地裁切
      toast.info(e?.message || String(e))
    }
    if (!imageUrl) {
      setSlices({ original: null, masked: null, synthetic: true })
      toast.info(t('paper.sliceMocked'))
      return
    }
    const original = await sliceImage(imageUrl, q.box, { scale: 1 })
    const masked = await sliceImage(imageUrl, q.box, { maskUrl: q.mask || null, blank: true, scale: 1 })
    setSlices({ original, masked })
    toast.success(t('paper.resliced'))
  }

  const confirmInto = async () => {
    if (!notebookId) {
      toast.error(t('upload.needNotebook'))
      return
    }
    setBusy(true)
    try {
      // E57 批量入库（服务端建错题 + 会话置 DONE）
      const { created } = await store.confirmSheetSession(sessionId, Number(notebookId), selected.map((q) => q.id))
      if (!created) {
        toast.error(t('paper.nothingToImport'))
        return
      }
      toast.success(t('paper.imported', { count: created }))
      navigate(`/student/notebook/${notebookId}`)
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('paper.splitTitle')}</h1>
          <p className="mt-3 text-[12px] text-sub">
            {t('paper.splitSubtitle', { count: session.questions.length })} · {t('common.selected', { count: session.questions.filter((q) => q.selected).length })}
          </p>
        </div>
        <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${session.status === '已完成' ? 'bg-successBg text-success' : 'bg-upload text-primaryDark'}`}>
          {session.status}
        </span>
      </div>

      {/* 模式切换 */}
      <div className="mt-4 inline-flex flex-wrap rounded-lg border border-line bg-surface p-0.5">
        {[
          { key: 'select', label: t('paper.tabSelect') },
          { key: 'box', label: t('paper.tabBox') },
          { key: 'mask', label: t('paper.tabMask') },
        ].map((m) => (
          <button
            key={m.key}
            onClick={() => { setTab(m.key); if (m.key === 'mask' && !selectedId) setSelectedId(pageQuestions[0]?.id ?? null) }}
            className={`h-8 rounded-md px-3 text-[12px] ${tab === m.key ? 'bg-upload text-primaryDark' : 'text-sub hover:text-ink'}`}
          >
            {m.label}
          </button>
        ))}
      </div>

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

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* 画布 */}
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
          {tab === 'mask' && (
            <p className="mt-2 text-[12px] text-sub">{t('upload.maskHint')}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={reslice} disabled={busy} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas disabled:opacity-60">{t('paper.redraw')}</button>
            <button onClick={() => setTab(tab === 'mask' ? 'box' : 'mask')} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">
              {tab === 'mask' ? t('paper.tabBox') : t('upload.maskTitle')}
            </button>
          </div>

          {slices && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg12 border border-line bg-surface p-3">
                <div className="text-[12px] text-sub">{t('ocr.originalSlice')}</div>
                {slices.original ? (
                  <img src={slices.original} alt="original slice" className="mt-2 w-full rounded" />
                ) : (
                  <div className="mt-2 flex h-24 items-center justify-center rounded bg-muted text-[11px] text-sub">{t('paper.sliceMock')}</div>
                )}
              </div>
              <div className="rounded-lg12 border border-line bg-surface p-3">
                <div className="text-[12px] text-sub">{t('ocr.maskedSlice')}</div>
                {slices.masked ? (
                  <img src={slices.masked} alt="masked slice" className="mt-2 w-full rounded" />
                ) : (
                  <div className="mt-2 flex h-24 items-center justify-center rounded bg-muted text-[11px] text-sub">{t('paper.sliceMock')}</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 题目列表 */}
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-ink">{t('paper.questionList')}</span>
            <div className="flex gap-2">
              <button onClick={() => setAll(true)} className="text-[12px] text-primaryDark">{t('paper.selectAll')}</button>
              <button onClick={() => setAll(false)} className="text-[12px] text-sub">{t('paper.selectNone')}</button>
              <button onClick={invert} className="text-[12px] text-sub">{t('paper.invert')}</button>
            </div>
          </div>

          <div className="mt-3 flex max-h-[520px] flex-col gap-2 overflow-auto pr-1">
            {pageQuestions.map((q) => (
              <div
                key={q.id}
                onClick={() => setSelectedId(q.id)}
                className={`cursor-pointer rounded-lg border p-3 ${q.id === selectedId ? 'border-primary bg-upload' : 'border-line bg-surface hover:bg-canvas'}`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={!!q.selected}
                    onChange={(e) => toggleSelect(q.id, e.currentTarget.checked, e.currentTarget)}
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1 h-4 w-4 accent-primary"
                    aria-label={t('paper.selectQuestion', { no: q.no })}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-sub">{t('paper.question', { no: q.no })}</span>
                      {q.verified && <span className="rounded bg-successBg px-1.5 text-[10px] text-success">{t('paper.verified')}</span>}
                      {q.mask && <span className="rounded bg-tagPink px-1.5 text-[10px] text-primaryDark">{t('upload.maskTitle')}</span>}
                    </div>
                    <div className="mt-1 line-clamp-2 text-[13px] text-ink">{q.stem}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* 入库 */}
          <div className="mt-5 rounded-lg12 border border-line bg-surface p-4">
            <label className="text-[12px] text-sub">{t('upload.targetNotebook')}</label>
            <select
              value={notebookId}
              onChange={(e) => setNotebookId(e.target.value)}
              className="mt-2 h-[38px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none focus:border-primary"
            >
              <option value="">{t('upload.selectNotebook')}</option>
              {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
            <button onClick={confirmInto} disabled={busy} className="mt-3 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-60">
              {t('paper.importSelected', { count: selected.length })}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button onClick={() => navigate('/student/whole-paper')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.prev')}</button>
        <div className="flex gap-3">
          <button onClick={() => navigate(`/student/paper/proofread?session=${sessionId}`)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('paper.nextProofread')}</button>
          <button onClick={confirmInto} disabled={busy} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-60">{t('paper.finishImport')}</button>
        </div>
      </div>
    </div>
  )
}
