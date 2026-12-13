import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { renderSyntheticPaper, A4_W, A4_H } from '../../utils/paper'

/**
 * 试卷画布 PaperCanvas
 * 整合「题框调整 + 手写遮罩」两类交互，供整卷拆题（D15/D16/D17）与 OCR 工作台（D19）共用：
 * - 缩放（鼠标滚轮 / 按钮 30%~200%）与平移（拖拽空白区）
 * - 题框：点击选中、拖拽移动、四角缩放、双击空白补画、Delete 删除
 * - 遮罩：画笔涂抹、撤销 / 重做 / 清除，导出遮罩 dataURL
 *
 * 坐标一律使用相对纸张的归一化值（0..1），与缩放比例无关。
 */
export default function PaperCanvas({
  imageUrl,
  questions = [],
  selectedId = null,
  onSelect,
  onBoxChange,
  onAddBox,
  onDeleteBox,
  mode = 'box',
  brushSize = 24,
  onBrushSize,
  maskUrlOf,
  onMaskCommit,
}) {
  const { t } = useTranslation()
  const stageRef = useRef(null)
  const imgWrapRef = useRef(null)
  const maskCanvasRef = useRef(null)
  const dragRef = useRef(null)

  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [natural, setNatural] = useState({ w: A4_W, h: A4_H })
  const [history, setHistory] = useState([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [painting, setPainting] = useState(false)

  // 未携带原图时合成一张试卷图（演示用）
  const synthetic = useMemo(
    () => (imageUrl ? '' : renderSyntheticPaper({ questions: Math.max(2, questions.length || 3) })),
    [imageUrl, questions.length],
  )
  const src = imageUrl || synthetic

  useEffect(() => {
    if (!src) return
    const img = new Image()
    img.onload = () => setNatural({ w: img.naturalWidth, h: img.naturalHeight })
    img.src = src
  }, [src])

  // 切换题目 / 模式时重置遮罩历史，并载入当前题目的遮罩
  useEffect(() => {
    const canvas = maskCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const url = selectedId && maskUrlOf ? maskUrlOf(selectedId) : null
    if (url) {
      const img = new Image()
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      img.src = url
    }
    setHistory([])
    setHistoryIndex(-1)
  }, [selectedId, mode, maskUrlOf])

  const stageBox = useCallback(() => {
    const el = imgWrapRef.current
    return el ? el.getBoundingClientRect() : null
  }, [])

  // ---------- 题框交互 ----------
  const beginDrag = (e, q, kind) => {
    if (mode !== 'box') return
    e.stopPropagation()
    onSelect?.(q.id)
    const rect = stageBox()
    if (!rect) return
    dragRef.current = {
      kind,
      id: q.id,
      startX: e.clientX,
      startY: e.clientY,
      box: { ...q.box },
      rect,
    }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e) => {
    const d = dragRef.current
    if (!d || d.kind === 'pan') return
    const dx = (e.clientX - d.startX) / d.rect.width
    const dy = (e.clientY - d.startY) / d.rect.height
    let { x, y, w, h } = d.box
    if (d.kind === 'move') {
      x = Math.min(Math.max(0, x + dx), 1 - w)
      y = Math.min(Math.max(0, y + dy), 1 - h)
    } else {
      // 四角缩放：分别调整宽高与起点
      if (d.kind.includes('e')) w = Math.min(Math.max(0.05, w + dx), 1 - x)
      if (d.kind.includes('s')) h = Math.min(Math.max(0.04, h + dy), 1 - y)
      if (d.kind.includes('w')) {
        const nw = Math.min(Math.max(0.05, w - dx), x + w)
        x = x + w - nw
        w = nw
      }
      if (d.kind.includes('n')) {
        const nh = Math.min(Math.max(0.04, h - dy), y + h)
        y = y + h - nh
        h = nh
      }
    }
    onBoxChange?.(d.id, { x, y, w, h })
  }

  const endDrag = () => { dragRef.current = null }

  // ---------- 遮罩绘制 ----------
  const maskPoint = (e) => {
    const canvas = maskCanvasRef.current
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  const pushHistory = () => {
    const canvas = maskCanvasRef.current
    if (!canvas) return
    const snap = canvas.toDataURL('image/png')
    setHistory((prev) => {
      const cut = prev.slice(0, historyIndex + 1)
      cut.push(snap)
      return cut.slice(-10)
    })
    setHistoryIndex((i) => Math.min(i + 1, 9))
  }

  const maskDown = (e) => {
    if (mode !== 'mask' || !selectedId) return
    const canvas = maskCanvasRef.current
    const ctx = canvas.getContext('2d')
    const p = maskPoint(e)
    ctx.strokeStyle = '#ffffff'
    ctx.fillStyle = '#ffffff'
    ctx.lineWidth = brushSize
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(p.x + 0.1, p.y + 0.1)
    ctx.stroke()
    setPainting(true)
    canvas.setPointerCapture?.(e.pointerId)
  }

  const maskMove = (e) => {
    if (!painting) return
    const ctx = maskCanvasRef.current.getContext('2d')
    const p = maskPoint(e)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
  }

  const maskUp = () => {
    if (!painting) return
    setPainting(false)
    pushHistory()
    if (selectedId && onMaskCommit) {
      onMaskCommit(selectedId, maskCanvasRef.current.toDataURL('image/png'))
    }
  }

  const restoreMask = (snap) => {
    const canvas = maskCanvasRef.current
    if (!canvas || !snap) return
    const img = new Image()
    img.onload = () => {
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      if (selectedId && onMaskCommit) onMaskCommit(selectedId, canvas.toDataURL('image/png'))
    }
    img.src = snap
  }

  const undo = () => {
    if (historyIndex <= 0) {
      restoreMask('')
      setHistoryIndex(-1)
      return
    }
    const idx = historyIndex - 1
    setHistoryIndex(idx)
    restoreMask(history[idx])
  }

  const redo = () => {
    if (historyIndex >= history.length - 1) return
    const idx = historyIndex + 1
    setHistoryIndex(idx)
    restoreMask(history[idx])
  }

  const clearMask = () => {
    const canvas = maskCanvasRef.current
    if (!canvas) return
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    pushHistory()
    if (selectedId && onMaskCommit) onMaskCommit(selectedId, '')
  }

  // 键盘：Delete 删除选中框，Esc 取消选中
  useEffect(() => {
    const onKey = (e) => {
      if (mode !== 'box') return
      if (e.key === 'Delete' && selectedId) onDeleteBox?.(selectedId)
      if (e.key === 'Escape') onSelect?.(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, selectedId, onDeleteBox, onSelect])

  // 背景平移（仅缩放模式且非框/遮罩操作时）
  const panDown = (e) => {
    if (e.target !== e.currentTarget) return
    onSelect?.(null)
    const startX = e.clientX
    const startY = e.clientY
    const origin = { ...pan }
    const move = (ev) => setPan({ x: origin.x + (ev.clientX - startX), y: origin.y + (ev.clientY - startY) })
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const onDoubleClick = (e) => {
    if (mode !== 'box') return
    if (e.target !== e.currentTarget) return
    const rect = stageBox()
    if (!rect) return
    const x = (e.clientX - rect.left) / rect.width
    const y = (e.clientY - rect.top) / rect.height
    onAddBox?.({
      x: Math.min(Math.max(0, x - 0.2), 0.6),
      y: Math.min(Math.max(0, y - 0.06), 0.9),
      w: 0.4,
      h: 0.14,
    })
  }

  const handles = ['nw', 'ne', 'sw', 'se']

  return (
    <div className="rounded-lg12 border border-line bg-surface">
      {/* 工具条 */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <span className="text-[12px] text-sub">{t('ocr.zoom')}</span>
        <button type="button" onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.1).toFixed(2)))} className="h-7 w-7 rounded border border-line text-[13px] hover:bg-canvas">−</button>
        <span className="w-12 text-center text-[12px] text-ink">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} className="h-7 w-7 rounded border border-line text-[13px] hover:bg-canvas">＋</button>
        <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }} className="h-7 rounded border border-line px-2 text-[12px] text-ink hover:bg-canvas">{t('ocr.fitWidth')}</button>
        {mode === 'mask' && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-sub">{t('upload.brushSize')}</span>
            <input
              type="range"
              min="8"
              max="64"
              value={brushSize}
              onChange={(e) => onBrushSize?.(Number(e.target.value))}
              className="w-24 accent-primary"
              aria-label={t('upload.brushSize')}
            />
            <span className="w-10 text-[12px] text-ink">{brushSize}px</span>
            <button type="button" onClick={undo} disabled={!history.length} className="h-7 rounded border border-line px-2 text-[12px] text-ink hover:bg-canvas disabled:opacity-40">{t('upload.undo')}</button>
            <button type="button" onClick={redo} disabled={historyIndex >= history.length - 1} className="h-7 rounded border border-line px-2 text-[12px] text-ink hover:bg-canvas disabled:opacity-40">{t('upload.redo')}</button>
            <button type="button" onClick={clearMask} className="h-7 rounded border border-line px-2 text-[12px] text-ink hover:bg-canvas">{t('upload.clearMask')}</button>
          </div>
        )}
      </div>

      {/* 画布区 */}
      <div className="overflow-auto bg-canvas p-3">
        <div
          ref={stageRef}
          className="mx-auto origin-top"
          style={{ width: `${zoom * 100}%`, maxWidth: zoom <= 1 ? '100%' : 'none', transform: `translate(${pan.x}px, ${pan.y}px)` }}
        >
          <div
            ref={imgWrapRef}
            className="relative w-full select-none"
            style={{ aspectRatio: `${natural.w} / ${natural.h}`, touchAction: mode === 'mask' ? 'none' : 'auto' }}
            onPointerDown={panDown}
            onDoubleClick={onDoubleClick}
          >
            <img src={src} alt="paper" className="pointer-events-none absolute inset-0 h-full w-full rounded object-contain" draggable={false} />

            {/* 遮罩层 */}
            <canvas
              ref={maskCanvasRef}
              width={natural.w}
              height={natural.h}
              className={`absolute inset-0 h-full w-full ${mode === 'mask' ? 'cursor-crosshair' : 'pointer-events-none'}`}
              onPointerDown={maskDown}
              onPointerMove={maskMove}
              onPointerUp={maskUp}
              onPointerLeave={maskUp}
            />

            {/* 题框层 */}
            {mode === 'box' && questions.map((q) => {
              const active = q.id === selectedId
              return (
                <div
                  key={q.id}
                  onPointerDown={(e) => beginDrag(e, q, 'move')}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  className={`absolute cursor-move border-2 ${active ? 'border-primary bg-primary/10' : 'border-primaryDark/40 bg-primaryDark/5 hover:border-primaryDark/70'}`}
                  style={{ left: `${q.box.x * 100}%`, top: `${q.box.y * 100}%`, width: `${q.box.w * 100}%`, height: `${q.box.h * 100}%` }}
                >
                  <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-primaryDark px-1.5 py-0.5 text-[10px] text-white">
                    {t('paper.question', { no: q.no })}
                  </span>
                  {active && handles.map((h) => (
                    <span
                      key={h}
                      onPointerDown={(e) => beginDrag(e, q, h)}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      className="absolute h-3 w-3 rounded-sm border border-white bg-primary"
                      style={{
                        left: h.includes('w') ? -6 : undefined,
                        right: h.includes('e') ? -6 : undefined,
                        top: h.includes('n') ? -6 : undefined,
                        bottom: h.includes('s') ? -6 : undefined,
                        cursor: `${h}-resize`,
                      }}
                    />
                  ))}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {mode === 'box' && (
        <div className="border-t border-line px-3 py-2 text-[11px] text-sub">{t('paper.boxHint')}</div>
      )}
    </div>
  )
}
