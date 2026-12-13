import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useRole } from '../../context/RoleContext'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState } from '../../components/common/States'
import { validateImage, readAsDataURL, compressImage, formatBytes } from '../../utils/image'

/** 提交用图片压缩上限：作答照片只需可读，控制 localStorage 体积 */
const SUBMIT_MAX_SIDE = 1280

/**
 * D43 学生提交作业（清单 78）
 * - 多张作答图片上传（格式/大小校验 + 前端压缩）与文字作答区
 * - 超过截止时间提交自动标记「迟交」
 * - 提交后不可修改，教师开放重交时例外（覆盖上次内容）
 * - 提交成功展示确认页
 */
export default function StudentSubmit() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const { user } = useRole()

  const fileRef = useRef(null)
  const [images, setImages] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [done, setDone] = useState(null)

  const row = useMemo(
    () => store.getStudentAssignments(user?.id).find((a) => a.id === Number(id)),
    [id, user?.id]
  )

  if (!row) {
    return (
      <EmptyState
        icon="🔍"
        title={t('homework.noSubmission')}
        desc={t('homework.emptyDesc')}
        action={t('homework.backToList')}
        onAction={() => navigate('/student/assignment')}
      />
    )
  }

  const sub = row.submission
  const locked = !!sub && !row.editable
  const showResult = () => navigate(`/student/assignment/${row.id}/result`)

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length) return
    const accepted = []
    for (const f of files) {
      const err = validateImage(f)
      if (err) {
        toast.error(`${f.name}：${err}`)
        continue
      }
      if (images.some((img) => img.name === f.name && img.size === f.size)) {
        toast.warning(t('homework.imagesDuplicated'))
        continue
      }
      accepted.push(f)
    }
    if (!accepted.length) return
    setBusy(true)
    try {
      const added = []
      for (const f of accepted) {
        const raw = await readAsDataURL(f)
        const { dataUrl, before, after, compressed } = await compressImage(raw, { maxSide: SUBMIT_MAX_SIDE })
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: f.name,
          size: f.size,
          sizeText: formatBytes(f.size),
          afterText: formatBytes(after),
          compressed,
          url: dataUrl,
        })
      }
      setImages((prev) => [...prev, ...added])
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const removeImage = (imgId) => setImages((prev) => prev.filter((img) => img.id !== imgId))

  const doSubmit = async () => {
    setBusy(true)
    try {
      const result = await store.submitAssignment({
        assignmentId: row.id,
        studentId: user?.id,
        text,
        images: images.map((img) => ({ name: img.name, size: img.sizeText, url: img.url })),
      })
      setDone(result)
      setConfirmOpen(false)
      toast.success(result.late ? t('homework.submitDoneLate') : t('homework.submitDone'))
    } catch (e) {
      setConfirmOpen(false)
      toast.error(t('homework.submitFailed', { message: e.message }))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <div className="rounded-lg12 border border-line bg-surface p-6 md:p-8">
          <div className="flex items-center gap-3">
            <span className={`flex h-11 w-11 items-center justify-center rounded-full text-[18px] ${done.late ? 'bg-tagPink text-primaryDark' : 'bg-successBg text-success'}`}>
              {done.late ? '!' : '✓'}
            </span>
            <div>
              <h1 className="text-[20px] font-semibold text-ink">{t('homework.successTitle')}</h1>
              <p className="mt-1 text-[12px] text-sub">
                {t('homework.successSubtitle', { title: row.title, teacher: row.teacher })}
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg bg-canvas p-4">
              <div className="text-[12px] text-sub">{t('homework.successTimeLabel')}</div>
              <div className="mt-1 text-[14px] font-semibold text-ink">{done.submission.submittedAt}</div>
            </div>
            <div className="rounded-lg bg-canvas p-4">
              <div className="text-[12px] text-sub">{t('homework.successStatus')}</div>
              <div className="mt-1 text-[14px] font-semibold text-ink">
                <span className={`rounded-md px-2 py-0.5 text-[12px] ${done.late ? 'bg-tagPink text-primaryDark' : 'bg-successBg text-success'}`}>
                  {done.late ? t('homework.successLateTag') : t('homework.successOnTimeTag')}
                </span>
              </div>
            </div>
            <div className="rounded-lg bg-canvas p-4">
              <div className="text-[12px] text-sub">{t('homework.successContent')}</div>
              <div className="mt-1 text-[14px] font-semibold text-ink">
                {t('homework.imageCount', { count: done.submission.images.length })}
              </div>
            </div>
          </div>

          {done.submission.text && (
            <div className="mt-4 rounded-lg bg-canvas p-4">
              <div className="text-[12px] text-sub">{t('homework.answerTextTitle')}</div>
              <p className="mt-1 whitespace-pre-wrap text-[13px] text-ink">{done.submission.text}</p>
            </div>
          )}

          <p className="mt-4 text-[12px] text-sub">{t('homework.successNotice')}</p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={() => navigate('/student/assignment')} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('homework.backToList')}</button>
            <button onClick={() => navigate('/student/similar')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('nav.similar')}</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('homework.submitTitle', { title: row.title })}</h1>
      <p className="mt-3 text-[12px] text-sub">{t('homework.submitSubtitle', { subject: row.subject, time: row.deadlineText })}</p>

      <div className="mt-5 flex flex-wrap gap-2">
        {row.past && !row.graded && (
          <div className="w-full rounded-lg12 border border-primary/40 bg-upload px-4 py-3 text-[12px] text-primaryDark">{t('homework.lateWarn')}</div>
        )}
        {row.status === '已批改' && (
          <div className="rounded-lg12 bg-muted px-4 py-3 text-[12px] text-primaryDark">{t('homework.gradedNotice')}</div>
        )}
        {row.status === '已提交' && locked && (
          <div className="rounded-lg12 bg-muted px-4 py-3 text-[12px] text-primaryDark">{t('homework.lockedNotice')}</div>
        )}
        {row.allowResubmit && sub && row.status !== '已批改' && (
          <div className="rounded-lg12 bg-successBg px-4 py-3 text-[12px] text-success">{t('homework.resubmitNotice')}</div>
        )}
      </div>

      <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
        <div className="text-[13px] text-sub">{t('homework.requirementTitle')}</div>
        <p className="mt-2 text-[14px] text-ink">{row.description || '—'}</p>
        <div className="mt-5 text-[13px] text-sub">{t('homework.noteTitle')}</div>
        <p className="mt-2 text-[14px] text-ink">{row.requirement || t('homework.deadline', { time: row.deadlineText })}</p>
      </div>

      {locked ? (
        <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
          <div className="text-[13px] text-sub">{t('homework.successContent')}</div>
          <p className="mt-2 text-[12px] text-sub">{t('homework.submittedAt', { time: sub.submittedAt })}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {(sub.images || []).map((img, i) => (
              <div key={i} className="w-[132px] rounded-lg border border-line bg-canvas p-2">
                {img.url ? (
                  <img src={img.url} alt={img.name} className="h-[96px] w-full rounded object-cover" />
                ) : (
                  <div className="flex h-[96px] items-center justify-center rounded bg-muted text-[11px] text-sub">{t('homework.imageCount', { count: 1 })}</div>
                )}
                <div className="mt-1 truncate text-[11px] text-sub" title={img.name}>{img.name}</div>
              </div>
            ))}
          </div>
          {sub.text && <p className="mt-4 whitespace-pre-wrap text-[13px] text-ink">{sub.text}</p>}
          {sub.status === '已批改' && (
            <button onClick={showResult} className="mt-5 h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('homework.viewResult')}</button>
          )}
        </div>
      ) : (
        <>
          <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
            <div className="text-[13px] text-sub">{t('homework.imagesTitle')}</div>
            <p className="mt-2 text-[12px] text-sub">{t('homework.imagesHint')}</p>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="mt-4 flex min-h-[160px] w-full items-center justify-center rounded-lg12 border border-dashed border-line bg-canvas text-center text-[15px] font-semibold text-ink hover:bg-upload disabled:opacity-50"
            >
              {busy ? t('common.processing') : t('homework.imagesPick')}
            </button>
            {images.length > 0 && (
              <>
                <div className="mt-4 flex flex-wrap gap-3">
                  {images.map((img) => (
                    <div key={img.id} className="w-[132px] rounded-lg border border-line bg-canvas p-2">
                      <img src={img.url} alt={img.name} className="h-[96px] w-full rounded object-cover" />
                      <div className="mt-1 truncate text-[11px] text-sub" title={img.name}>{img.name}</div>
                      <div className="text-[10px] text-sub">
                        {img.compressed ? t('homework.imagesCompressed', { before: img.sizeText, after: img.afterText }) : t('homework.imagesOriginal', { size: img.sizeText })}
                      </div>
                      <button onClick={() => removeImage(img.id)} className="mt-1 text-[11px] text-red-500 hover:underline">{t('homework.imagesRemove')}</button>
                    </div>
                  ))}
                </div>
                <button onClick={() => setImages([])} className="mt-3 text-[12px] text-sub hover:text-ink">{t('homework.imagesClearAll')}</button>
              </>
            )}
          </div>

          <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
            <div className="text-[13px] text-sub">{t('homework.answerTextTitle')}</div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              placeholder={t('homework.answerTextPlaceholder')}
              className="mt-3 w-full rounded-lg12 border border-line bg-canvas p-4 text-[13px] text-ink outline-none focus:border-primary"
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <button onClick={() => navigate('/student/assignment')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('homework.backToList')}</button>
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={busy || (!text.trim() && !images.length)}
              className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-40"
            >
              {row.submission ? t('homework.resubmit') : t('homework.submit')}
            </button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={t('homework.submitConfirmTitle')}
        description={`${t('homework.submitConfirmDesc', { images: images.length, chars: text.trim().length })}${row.past ? ` ${t('homework.submitConfirmDescLate')}` : ''}`}
        confirmText={t('common.confirm')}
        cancelText={t('common.cancel')}
        onConfirm={doSubmit}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}
