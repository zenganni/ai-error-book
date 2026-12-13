import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { notebookApi } from '../../api'
import { useToast } from '../../components/common/Toast'

/**
 * D05 新建错题本
 * - 名称长度 1-30 字符校验
 * - 防重名校验（后端返回 NB_NAME_DUPLICATE）
 * - 创建后跳转列表
 */
export default function NewNotebook() {
  const navigate = useNavigate()
  const toast = useToast()
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) { setError('请输入错题本名称'); return }
    if (n.length > 30) { setError('名称不能超过 30 个字符'); return }
    setLoading(true)
    try {
      await notebookApi.create(n, desc.trim())
      toast.success(`错题本「${n}」创建成功`)
      navigate('/student/notebook')
    } catch (e) {
      setError(e.message || '创建失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">我的错题本</h1>
      <div className="mt-6 flex justify-center">
        <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8">
          <h2 className="text-center text-lg font-semibold text-ink">新建错题本</h2>
          <p className="mt-2 text-center text-xs text-sub">按科目、专题或考试建立专属收纳空间</p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="text-xs text-sub">错题本名称 *</label>
              <input
                value={name}
                onChange={(e) => { setName(e.target.value); setError('') }}
                maxLength={30}
                className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
                placeholder="如：数学 · 高一函数"
              />
              <div className="mt-1 flex justify-between">
                {error ? <p className="text-xs text-red-500">{error}</p> : <span />}
                <span className="text-xs text-sub">{name.length}/30</span>
              </div>
            </div>
            <div>
              <label className="text-xs text-sub">描述（选填）</label>
              <textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                maxLength={100}
                rows={2}
                className="mt-2 w-full rounded-md border border-line bg-surface p-3 text-sm outline-none focus:border-primary"
                placeholder="如：函数、方程、图象"
              />
            </div>
            <p className="text-xs text-sub">本内题目可继续按知识点、掌握度、年级筛选。</p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => navigate('/student/notebook')} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">取消</button>
              <button type="submit" disabled={loading} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90 disabled:opacity-60">{loading ? '创建中…' : '创建错题本'}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
