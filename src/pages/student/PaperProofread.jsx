import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { EmptyState } from '../../components/common/States'
import FormulaRenderer from '../../components/common/FormulaRenderer'

/**
 * D18 整卷逐题分析与校对
 * - 左侧原图切片，右侧表单编辑题干 / 答案 / 解析（LaTeX 实时预览）
 * - 逐题 AI 分析，成功后可直接人工修正；保存即标记「已校对」
 * - 顶部进度，支持上一题 / 下一题；完成后批量入库
 */
export default function PaperProofread() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const sessionId = Number(params.get('session')) || store.getSheetSessions()[0]?.id

  const [session, setSession] = useState(() => (sessionId ? store.getSheetSession(sessionId) : null))
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notebookId, setNotebookId] = useState('')
  const [form, setForm] = useState({ stem: '', answer: '', analysis: '' })

  const notebooks = store.getNotebooks()
  const reload = () => setSession(sessionId ? { ...store.getSheetSession(sessionId) } : null)
  useEffect(() => { reload() }, [sessionId])

  const questions = useMemo(() => (session ? session.questions : []), [session])
  const current = questions[index]

  useEffect(() => {
    if (current) setForm({ stem: current.stem || '', answer: current.answer || '', analysis: current.analysis || '' })
  }, [index, current?.id])

  if (!session) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <EmptyState icon="🗂️" title={t('paper.noSession')} desc={t('paper.noSessionDesc')} action={t('paper.title')} onAction={() => navigate('/student/whole-paper')} />
      </div>
    )
  }

  if (!current) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <EmptyState icon="📄" title={t('paper.noQuestion')} desc={t('paper.noQuestionDesc')} action={t('paper.splitTitle')} onAction={() => navigate(`/student/paper/split?session=${sessionId}`)} />
      </div>
    )
  }

  const verifiedCount = questions.filter((q) => q.verified).length

  /** E55 单题 AI 分析：服务端落库后回读，失败由服务端报错驱动重试 */
  const analyzeCurrent = async () => {
    if (busy) return
    setBusy(true)
    try {
      const q = await store.analyzeSheetQuestion(sessionId, current.id)
      setForm({ stem: q.stem, answer: q.answer, analysis: q.analysis })
      reload()
      toast.success(t('paper.analyzed'))
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  /** E56 校对保存单题 */
  const save = async () => {
    if (!form.stem.trim()) {
      toast.error(t('paper.stemRequired'))
      return
    }
    if (busy) return
    setBusy(true)
    try {
      await store.verifySheetQuestion(sessionId, current.id, form)
      reload()
      toast.success(t('paper.verifiedToast'))
      if (index < questions.length - 1) setIndex(index + 1)
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  /** E57 批量入库到指定错题本 */
  const importAll = async () => {
    if (!notebookId) {
      toast.error(t('upload.needNotebook'))
      return
    }
    const ids = questions.filter((q) => q.selected && q.statusCode !== 'PENDING').map((q) => q.id)
    if (!ids.length) {
      toast.error(t('paper.nothingToImport'))
      return
    }
    setBusy(true)
    try {
      const { created } = await store.confirmSheetSession(sessionId, Number(notebookId), ids)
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
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('paper.proofreadTitle')}</h1>
          <p className="mt-3 text-[12px] text-sub">
            {t('paper.proofreadSubtitle', { total: questions.length, verified: verifiedCount })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-sub">{t('ocr.sliceTotal', { current: index + 1, total: questions.length })}</span>
        </div>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${questions.length ? (verifiedCount / questions.length) * 100 : 0}%` }} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 左：原图切片 */}
        <div className="rounded-lg12 border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-sub">{t('ocr.originalSlice')}</span>
            <span className={`flex h-[22px] items-center rounded-md px-2 text-[11px] ${current.verified ? 'bg-successBg text-success' : current.statusCode === 'OK' ? 'bg-upload text-primaryDark' : 'bg-muted text-sub'}`}>
              {current.verified ? t('paper.verified') : current.status}
            </span>
          </div>
          <div className="mt-4 flex min-h-[240px] items-center justify-center rounded-lg bg-muted text-[12px] text-sub">
            {current.slice || (current.stem && current.stem !== '（待识别）') ? (
              <div className="space-y-2 p-4 text-center">
                <div className="text-[13px] text-ink">{t('paper.sliceReady', { no: current.no })}</div>
                {current.mask && <div className="text-[11px] text-primaryDark">{t('paper.maskApplied')}</div>}
              </div>
            ) : (
              <div className="p-4 text-center">
                <div className="text-[13px] text-ink">{t('paper.notAnalyzed')}</div>
                <p className="mt-2 text-[11px]">{t('paper.notAnalyzedHint')}</p>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={analyzeCurrent} disabled={busy} className="h-10 rounded-lg bg-primary px-4 text-[13px] text-white hover:opacity-90 disabled:opacity-60">
              {busy ? t('ocr.recognizing') : t('ocr.recognize')}
            </button>
            <button onClick={() => navigate(`/student/paper/split?session=${sessionId}`)} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">
              {t('paper.tabBox')}
            </button>
          </div>
        </div>

        {/* 右：表单 */}
        <div className="rounded-lg12 border border-line bg-surface p-5">
          <span className="text-[12px] text-sub">{t('ocr.editSlice')}</span>
          <div className="mt-4 space-y-4">
            <div>
              <label className="text-[12px] text-sub">{t('ocr.stem')}</label>
              <textarea
                value={form.stem}
                onChange={(e) => setForm({ ...form, stem: e.target.value })}
                className="mt-2 min-h-[90px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[12px] text-sub">{t('ocr.answer')}</label>
              <textarea
                value={form.answer}
                onChange={(e) => setForm({ ...form, answer: e.target.value })}
                className="mt-2 min-h-[60px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[12px] text-sub">{t('ocr.analysis')}（{t('ocr.latexHint')}）</label>
              <textarea
                value={form.analysis}
                onChange={(e) => setForm({ ...form, analysis: e.target.value })}
                className="mt-2 min-h-[90px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary"
              />
              <div className="mt-2 rounded-md border border-line bg-canvas p-3">
                <div className="text-[11px] text-sub">{t('ocr.preview')}</div>
                <div className="mt-2 text-[13px] text-ink">
                  <FormulaRenderer content={form.analysis || t('ocr.previewEmpty')} />
                </div>
              </div>
            </div>
          </div>
          <button onClick={save} disabled={busy} className="mt-4 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-60">{t('ocr.saveVerified')}</button>
        </div>
      </div>

      {/* 题目切换 */}
      <div className="mt-5 flex items-center justify-between">
        <button
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          disabled={index === 0}
          className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas disabled:opacity-40"
        >
          {t('common.prev')}
        </button>
        <div className="flex flex-wrap justify-center gap-1.5">
          {questions.map((q, i) => (
            <button
              key={q.id}
              onClick={() => setIndex(i)}
              className={`h-7 w-7 rounded text-[11px] ${i === index ? 'bg-primary text-white' : q.verified ? 'bg-successBg text-success' : 'bg-muted text-sub'}`}
              aria-label={t('paper.question', { no: q.no })}
            >
              {q.no}
            </button>
          ))}
        </div>
        <button
          onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
          disabled={index === questions.length - 1}
          className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas disabled:opacity-40"
        >
          {t('common.next')}
        </button>
      </div>

      {/* 批量入库 */}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3 rounded-lg12 border border-line bg-surface p-4">
        <div className="min-w-[220px]">
          <label className="text-[12px] text-sub">{t('upload.targetNotebook')}</label>
          <select
            value={notebookId}
            onChange={(e) => setNotebookId(e.target.value)}
            className="mt-2 h-[38px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none focus:border-primary"
          >
            <option value="">{t('upload.selectNotebook')}</option>
            {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </div>
        <div className="flex gap-3">
          <button onClick={() => navigate(`/student/paper/split?session=${sessionId}`)} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('common.prev')}</button>
          <button onClick={importAll} disabled={busy} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-60">{t('paper.finishImport')}</button>
        </div>
      </div>
    </div>
  )
}
