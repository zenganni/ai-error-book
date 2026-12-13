import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'
import { useUpload } from '../../context/UploadContext'
import { useToast } from '../../components/common/Toast'
import { fileToDataUrl, compressDataUrl } from '../../utils/imageTransform'

/**
 * D08 录入方式与上传图片
 * - 选择目标错题本
 * - 拖拽/点击上传图片
 * - 格式校验（JPG/PNG/WebP）和大小校验（≤10MB）
 * - 前端压缩（长边 2048px）
 */
export default function Upload() {
  const navigate = useNavigate()
  const toast = useToast()
  const { update, reset } = useUpload()
  const inputRef = useRef()

  const [notebookId, setNotebookId] = useState('')
  const [method, setMethod] = useState('single')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const notebooks = store.getNotebooks()

  const handleFile = (f) => {
    if (!f) return
    setError('')
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(f.type)) {
      setError('仅支持 JPG / PNG / WebP 格式')
      return
    }
    if (f.size > 10 * 1024 * 1024) {
      setError('图片大小不能超过 10MB')
      return
    }
    setFile(f)
    fileToDataUrl(f).then(setPreview).catch((e) => setError(e.message))
  }

  const handleNext = async () => {
    if (!notebookId) { setError('请选择目标错题本'); return }
    if (!file) { setError('请上传题目图片'); return }
    setLoading(true)
    try {
      const compressed = await compressDataUrl(preview)
      update({ notebookId, imageData: compressed, fileName: file.name })
      navigate('/student/upload/crop')
    } catch (e) {
      setError(e.message || '图片处理失败')
    } finally {
      setLoading(false)
    }
  }

  const methods = [
    { key: 'single', t: '拍照上传', d: '适合单题，立即识别' },
    { key: 'batch', t: '多图批量', d: '一次上传多题，逐题校对', href: '/student/batch-upload' },
    { key: 'paper', t: '整卷上传', d: '整页自动拆题并批量校对', href: '/student/whole-paper' },
  ]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">添加错题</h1>
          <p className="mt-3 text-xs text-sub">先选择错题本、录入方式，再上传图片。</p>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-2 flex-wrap">
        {['上传图片', '裁剪与调整', 'AI 分析', '校对并保存'].map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs ${i === 0 ? 'bg-primary text-white' : 'bg-muted text-sub'}`}>{i + 1}</div>
            <span className={`text-sm ${i === 0 ? 'text-ink' : 'text-sub'}`}>{s}</span>
            {i < 3 && <span className="text-sub">→</span>}
          </div>
        ))}
      </div>

      <div className="mt-6 max-w-3xl space-y-6">
        <div>
          <div className="flex items-center justify-between">
            <label className="text-xs text-sub">放入哪本错题本？ *</label>
            <button onClick={() => navigate('/student/notebook/new')} className="text-xs text-primaryDark">+ 新建错题本</button>
          </div>
          <select value={notebookId} onChange={(e) => setNotebookId(e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary">
            <option value="">请选择错题本</option>
            {notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}（{n.count} 题）</option>)}
          </select>
        </div>

        <div>
          <label className="text-xs text-sub">选择录入方式</label>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {methods.map((m) => (
              <div
                key={m.key}
                onClick={() => {
                  setMethod(m.key)
                  if (m.href) navigate(m.href)
                }}
                className={`cursor-pointer rounded-xl border p-5 ${method === m.key ? 'border-primary bg-upload' : 'border-line bg-surface'}`}
              >
                <div className="text-sm font-semibold text-ink">{m.t}</div>
                <p className="mt-2 text-xs text-sub">{m.d}</p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs text-sub">上传题目图片 *</label>
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files[0]) }}
            className="mt-2 flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-canvas p-6 text-center hover:border-primary"
          >
            {preview ? (
              <div className="space-y-3">
                <img src={preview} alt="预览" className="max-h-[200px] rounded-lg" />
                <p className="text-xs text-sub">{file?.name} · {(file.size / 1024).toFixed(0)} KB</p>
                <button onClick={(e) => { e.stopPropagation(); setFile(null); setPreview('') }} className="text-xs text-red-500 hover:underline">重新选择</button>
              </div>
            ) : (
              <div>
                <div className="text-base font-semibold text-ink">拖拽图片到此处，或点击选择</div>
                <p className="mt-3 text-xs text-sub">支持 JPG / PNG / WebP，单张不超过 10 MB</p>
              </div>
            )}
          </div>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleFile(e.target.files[0])} />
        </div>

        {error && <div className="rounded-md bg-tagPink px-3 py-2 text-xs text-primaryDark">{error}</div>}

        <div className="flex justify-between">
          <button onClick={() => { reset(); navigate('/student') }} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">返回工作台</button>
          <button onClick={handleNext} disabled={loading} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90 disabled:opacity-60">
            {loading ? '处理中…' : '下一步：裁剪'}
          </button>
        </div>
      </div>
    </div>
  )
}
