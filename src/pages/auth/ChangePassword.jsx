import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '../../context/RoleContext'
import { useToast } from '../../components/common/Toast'

/**
 * 密码修改页
 * - 首登强制改密：无需原密码，调用 /users/me/force-password
 * - 常规改密：需原密码，调用 /users/me/password
 * - 改密成功后清除 mustChangePassword 标记
 */
export default function ChangePassword() {
  const navigate = useNavigate()
  const { changePassword, forcePassword, logout, user } = useRole()
  const toast = useToast()
  const isForce = user?.mustChangePassword === true
  const [form, setForm] = useState({ oldPwd: '', newPwd: '', confirmPwd: '' })
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const validate = () => {
    const e = {}
    if (!isForce && !form.oldPwd) e.oldPwd = '请输入原密码'
    if (!form.newPwd) e.newPwd = '请输入新密码'
    else if (form.newPwd.length < 6) e.newPwd = '密码至少 6 位'
    else if (form.newPwd === form.oldPwd) e.newPwd = '新密码不能与原密码相同'
    if (!form.confirmPwd) e.confirmPwd = '请再次输入新密码'
    else if (form.confirmPwd !== form.newPwd) e.confirmPwd = '两次密码不一致'
    return e
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errs = validate()
    setErrors(errs)
    if (Object.keys(errs).length) return

    setLoading(true)
    const res = isForce
      ? await forcePassword(form.newPwd, form.confirmPwd)
      : await changePassword(form.oldPwd, form.newPwd, form.confirmPwd)
    setLoading(false)
    if (!res.ok) {
      setErrors(isForce ? { newPwd: res.message } : { oldPwd: res.message })
      return
    }
    toast.success('密码修改成功')
    if (isForce) {
      navigate('/', { replace: true })
    } else {
      logout()
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 shadow-lg">
        <div className="text-center">
          <div className="text-4xl">🔒</div>
          <h1 className="mt-4 text-xl font-semibold text-ink">
            {isForce ? '为了账号安全，请修改密码' : '修改密码'}
          </h1>
          <p className="mt-2 text-xs text-sub">
            {isForce ? '首次登录必须设置新密码后才能继续使用' : '修改后需要重新登录'}
          </p>
        </div>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {!isForce && (
            <div>
              <label className="text-xs text-sub">原密码 *</label>
              <input
                type="password"
                value={form.oldPwd}
                onChange={(e) => setField('oldPwd', e.target.value)}
                className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
                placeholder="请输入原密码"
              />
              {errors.oldPwd && <p className="mt-1 text-xs text-red-500">{errors.oldPwd}</p>}
            </div>
          )}
          <div>
            <label className="text-xs text-sub">新密码 *</label>
            <input
              type="password"
              value={form.newPwd}
              onChange={(e) => setField('newPwd', e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder="至少 6 位"
            />
            {errors.newPwd && <p className="mt-1 text-xs text-red-500">{errors.newPwd}</p>}
          </div>
          <div>
            <label className="text-xs text-sub">确认新密码 *</label>
            <input
              type="password"
              value={form.confirmPwd}
              onChange={(e) => setField('confirmPwd', e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder="再次输入新密码"
            />
            {errors.confirmPwd && <p className="mt-1 text-xs text-red-500">{errors.confirmPwd}</p>}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 h-10 w-full rounded-lg bg-primary text-sm text-white hover:opacity-90 disabled:opacity-60"
          >
            {loading ? '修改中…' : '确认修改'}
          </button>
        </form>
      </div>
    </div>
  )
}
