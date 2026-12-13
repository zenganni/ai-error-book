import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { validateImage, readAsDataURL, compressImage, formatBytes } from '../../utils/image'

/**
 * M09A 上传作答（移动端）
 * 文字 + 作答照片一并走 E97（multipart），超截止由服务端标迟交。
 */
export default function MSubmit() {
  const navigate = useNavigate()
  const toast = useToast()
  const { id } = useParams()
  const fileRef = useRef(null)
  const [text, setText] = useState('')
  const [images, setImages] = useState([])
  const [busy, setBusy] = useState(false)

  const me = store.getMe()
  const row = useMemo(
    () => store.getStudentAssignments(me?.id).find((a) => a.id === Number(id)),
    [id, me?.id]
  )

  if (!row) {
    return (
      <div className="px-4 py-5">
        <h1 className="text-[20px] font-semibold text-ink">提交作业</h1>
        <p className="mt-4 text-[12px] text-sub">看不到这份作业，可能是还没加入班级。</p>
        <button onClick={() => navigate('/m/assignment')} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90">返回作业列表</button>
      </div>
    )
  }

  const locked = !!row.submission && !row.editable

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || [])
    const accepted = []
    for (const f of files) {
      const err = validateImage(f)
      if (err) { toast.error(`${f.name}：${err}`); continue }
      accepted.push(f)
    }
    if (!accepted.length) return
    setBusy(true)
    try {
      const added = []
      for (const f of accepted) {
        const url = await compressImage(await readAsDataURL(f), { maxSide: 1280 })
        added.push({ name: f.name, size: formatBytes(f.size), url, file: f })
      }
      setImages((prev) => [...prev, ...added])
    } catch (e) {
      toast.error(e?.message || '图片处理失败')
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    if (!text.trim() && !images.length) { toast.error('请填写答案或上传作答图片'); return }
    setBusy(true)
    try {
      const r = await store.submitAssignment({ assignmentId: row.id, text, images })
      toast.success(r?.late ? '已提交（标记为迟交）' : '提交成功')
      navigate('/m/assignment')
    } catch (e) {
      toast.error(e?.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">提交{row.title}</h1>
      <div className="mt-4 rounded-lg12 border border-line bg-surface p-4">
        <div className="text-[11px] text-sub">作业要求</div>
        <p className="mt-2 text-[13px] text-ink">{row.description || '独立作答并写出过程，可上传图片或填写文字答案。'}</p>
        <div className="mt-3 text-[11px] text-sub">截止时间</div>
        <p className="mt-1 text-[13px] text-ink">{row.deadlineText}{row.past ? ' · 已过截止，提交将标记迟交' : ''}</p>
      </div>

      <div className="mt-4">
        <div className="text-[11px] text-sub">文字作答</div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} disabled={locked} className="mt-2 min-h-[100px] w-full rounded-md border border-line bg-canvas p-3 text-[13px] outline-none focus:border-primary disabled:opacity-60" />
      </div>

      <div
        onClick={() => !locked && fileRef.current?.click()}
        className="mt-4 flex min-h-[120px] flex-wrap items-center justify-center gap-2 rounded-lg12 border border-dashed border-line bg-canvas p-3 text-center"
      >
        {images.length === 0 && <span className="text-[13px] text-sub">+ 拍摄或选择作答图片</span>}
        {images.map((img, i) => (
          <div key={`${img.name}-${i}`} className="relative">
            <img src={img.url} alt={img.name} className="h-20 w-20 rounded-md object-cover" />
            {!locked && (
              <button onClick={(e) => { e.stopPropagation(); setImages((prev) => prev.filter((_, x) => x !== i)) }} className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[11px] text-white">×</button>
            )}
          </div>
        ))}
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />

      {locked ? (
        <p className="mt-4 text-[12px] text-sub">已提交且教师未开放重交。</p>
      ) : (
        <button onClick={submit} disabled={busy} className="mt-5 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-50">
          {busy ? '提交中…' : '确认提交'}
        </button>
      )}
    </div>
  )
}
