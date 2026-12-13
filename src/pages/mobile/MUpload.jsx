import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'
import { useUpload } from '../../context/UploadContext'
import { fileToDataUrl, compressDataUrl } from '../../utils/imageTransform'

/**
 * M02 拍照与上传（移动端）
 * 选错题本 + 拍照/相册选图，压缩后交给裁剪页；与桌面 D08 共用 UploadContext。
 */
export default function MUpload() {
  const navigate = useNavigate()
  const { update, reset } = useUpload()
  const inputRef = useRef()
  const notebooks = store.getNotebooks()
  const [notebookId, setNotebookId] = useState('')
  const [preview, setPreview] = useState('')
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleFile = async (f) => {
    if (!f) return
    setError('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { setError('仅支持 JPG / PNG / WebP'); return }
    if (f.size > 10 * 1024 * 1024) { setError('图片大小不能超过 10MB'); return }
    setBusy(true)
    try {
      const url = await compressDataUrl(await fileToDataUrl(f))
      setPreview(url)
      setFileName(f.name)
    } catch (e) {
      setError(e?.message || '图片读取失败')
    } finally {
      setBusy(false)
    }
  }

  const next = () => {
    if (!notebookId) { setError('请选择目标错题本'); return }
    if (!preview) { setError('请先拍照或选择图片'); return }
    update({ notebookId, imageData: preview, fileName })
    navigate('/m/crop')
  }

  return (
    <div className="px-4 py-5">
      <h1 className="text-[20px] font-semibold text-ink">拍照录入</h1>
      <p className="mt-1 text-[12px] text-sub">对准一道题，保持清晰。</p>

      <label className="mt-4 block text-[11px] text-sub">放入哪本错题本</label>
      <select value={notebookId} onChange={(e) => setNotebookId(e.target.value)} className="mt-2 h-10 w-full rounded-lg border border-line bg-surface px-3 text-[13px] outline-none focus:border-primary">
        <option value="">请选择错题本</option>
        {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}（{n.count} 题）</option>)}
      </select>

      <div
        onClick={() => inputRef.current?.click()}
        className="mt-4 flex aspect-[3/4] items-center justify-center rounded-lg12 border border-dashed border-line bg-canvas"
      >
        {preview ? (
          <img src={preview} alt="预览" className="max-h-full max-w-full rounded-lg" />
        ) : (
          <div className="text-center">
            <div className="text-[15px] font-semibold text-ink">{busy ? '处理中…' : '点击拍照'}</div>
            <p className="mt-2 text-[12px] text-sub">或从相册选择</p>
          </div>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={(e) => handleFile(e.target.files[0])} />

      {error && <p className="mt-3 rounded-md bg-tagPink px-3 py-2 text-[12px] text-primaryDark">{error}</p>}

      <div className="mt-4 flex gap-3">
        <button onClick={() => { reset(); navigate('/m/home') }} className="h-10 flex-1 rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">取消</button>
        <button onClick={next} disabled={busy} className="h-10 flex-1 rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-50">下一步</button>
      </div>
    </div>
  )
}
