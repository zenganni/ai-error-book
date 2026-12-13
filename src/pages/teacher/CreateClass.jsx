import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'
import { useToast } from '../../components/common/Toast'

/**
 * D39B 创建班级与凭码加入（教师端）
 * - 班级名称必填校验
 * - 班级码由服务端 E81 生成，本页不预生成
 * - 创建后跳转班级管理
 */
export default function CreateClass() {
  const navigate = useNavigate()
  const toast = useToast()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!name.trim()) { setError('请输入班级名称'); return }
    setSubmitting(true)
    try {
      const created = await store.addClass(name.trim())
      toast.success(`班级「${created?.name}」创建成功，班级码 ${created?.code}`)
      navigate('/teacher/class')
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">创建班级</h1>
      <p className="mt-3 text-xs text-sub">建立班级后，学生可凭班级码加入。</p>

      <div className="mt-6 max-w-xl rounded-xl border border-line bg-surface p-8">
        <form onSubmit={handleSubmit}>
          <div>
            <label className="text-xs text-sub">班级名称 *</label>
            <input
              value={name}
              onChange={(e) => { setName(e.target.value); setError('') }}
              maxLength={30}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder="如：高一（3）班 · 数学"
            />
            {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
          </div>
          <div className="mt-8 flex justify-end gap-3">
            <button type="button" onClick={() => navigate('/teacher/class')} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">取消</button>
            <button type="submit" className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">创建班级</button>
          </div>
        </form>
      </div>
    </div>
  )
}
