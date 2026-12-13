import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'
import request from '../../api/request.js'
import { authApi } from '../../api'
import { useToast } from '../../components/common/Toast'

/**
 * D03 注册页
 * - 注册开关来自 GET /api/auth/registration-status（后端不可达时降级本地配置）
 * - 提交 POST /api/auth/register（后端不可达时降级本地账号体系）
 * - 邮箱格式校验、密码 ≥6 位、两次密码一致校验（与后端策略一致）
 * - 邮箱查重（后端统一小写归一）
 * - 学段与入学年份联动（后端 stage 枚举 PRIMARY/JUNIOR/SENIOR/COLLEGE）
 */

const STAGE_LABEL = { PRIMARY: '小学', JUNIOR: '初中', SENIOR: '高中', COLLEGE: '大学' }

export default function Register() {
  const navigate = useNavigate()
  const toast = useToast()
  // null=加载中；布尔=开关状态
  const [open, setOpen] = useState(null)
  const [form, setForm] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    name: '',
    stage: 'SENIOR',
    enrollYear: '2026',
  })
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let alive = true
    request.get('/api/auth/registration-status')
      .then((r) => { if (alive) setOpen(!!r.open) })
      .catch((e) => {
        // 仅基础设施故障（后端不可达 502/503/504/断网）降级本地配置；其余业务错误按关闭处理
        const infra = !e?.status || [502, 503, 504].includes(e.status)
        if (alive) setOpen(infra ? !!store.getSystemConfig().registrationOpen : false)
      })
    return () => { alive = false }
  }, [])

  const stages = [
    { value: 'PRIMARY', label: '小学' },
    { value: 'JUNIOR', label: '初中' },
    { value: 'SENIOR', label: '高中' },
    { value: 'COLLEGE', label: '大学' },
  ]
  const yearMap = {
    PRIMARY: ['2019', '2020', '2021', '2022', '2023', '2024'],
    JUNIOR: ['2022', '2023', '2024', '2025'],
    SENIOR: ['2023', '2024', '2025', '2026'],
    COLLEGE: ['2022', '2023', '2024', '2025'],
  }

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const validate = () => {
    const e = {}
    if (!form.email) e.email = '请输入邮箱'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = '邮箱格式不正确'

    if (!form.password) e.password = '请输入密码'
    else if (form.password.length < 6) e.password = '密码至少 6 位'

    if (!form.confirmPassword) e.confirmPassword = '请再次输入密码'
    else if (form.confirmPassword !== form.password) e.confirmPassword = '两次密码不一致'

    return e
  }

  // 后端不可达时的本地降级注册（mock 账号体系，保证开发流程不中断）
  const registerLocal = () => {
    if (store.getUserByUsername(form.email.trim())) throw new Error('该邮箱已被注册')
    store.addUser({
      username: form.email.trim(),
      password: form.password,
      name: form.name || form.email.split('@')[0],
      email: form.email.trim(),
      role: 'student',
      stage: STAGE_LABEL[form.stage],
      enrollYear: form.enrollYear,
      firstLogin: true,
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errs = validate()
    setErrors(errs)
    if (Object.keys(errs).length) return

    setLoading(true)
    try {
      try {
        await authApi.register({
          email: form.email.trim(),
          password: form.password,
          confirmPassword: form.confirmPassword,
          name: form.name || form.email.split('@')[0],
          stage: form.stage,
          enrollYear: Number(form.enrollYear),
        })
      } catch (err) {
        // 业务错误（409 邮箱重复 / 403 注册关闭 / 422 密码策略）直接提示
        if (err?.status && ![502, 503, 504].includes(err.status)) throw err
        // 后端不可达 → 降级本地账号，流程不中断
        registerLocal()
      }
      toast.success('注册成功，请登录')
      navigate('/login')
    } catch (err) {
      if (err.code === 'AUTH_EMAIL_DUPLICATE') {
        setErrors({ email: err.message })
      } else if (err.code === 'AUTH_REGISTRATION_CLOSED') {
        toast.error(err.message)
      } else {
        toast.error(err.message || '注册失败')
      }
    } finally {
      setLoading(false)
    }
  }

  if (open === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="text-sm text-sub">正在获取注册状态…</div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 py-12">
      {!open ? (
        <div className="w-full max-w-md rounded-lg border border-line bg-surface p-8 text-center shadow-lg">
          <div className="text-4xl">🔒</div>
          <h1 className="mt-4 text-lg font-semibold text-ink">注册已关闭</h1>
          <p className="mt-3 text-sm text-sub">当前系统暂不开放注册，请联系管理员获取账号。</p>
          <button onClick={() => navigate('/login')} className="mt-6 h-10 w-full rounded-lg bg-primary text-sm text-white hover:opacity-90">前往登录</button>
        </div>
      ) : (
      <div className="w-full max-w-md rounded-lg border border-line bg-surface p-8 shadow-lg">
        <div className="text-center">
          <div className="text-xl font-bold text-ink">AI 错题本</div>
          <h1 className="mt-6 text-xl font-semibold text-ink">建立你的学习空间</h1>
          <p className="mt-3 text-xs text-sub">补充学习资料后，录题时自动带出年级与学期</p>
        </div>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="text-xs text-sub">邮箱 *</label>
            <input
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder="name@example.com"
            />
            {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email}</p>}
          </div>

          <div>
            <label className="text-xs text-sub">密码 *</label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setField('password', e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder="至少 6 位"
            />
            {errors.password && <p className="mt-1 text-xs text-red-500">{errors.password}</p>}
          </div>

          <div>
            <label className="text-xs text-sub">确认密码 *</label>
            <input
              type="password"
              value={form.confirmPassword}
              onChange={(e) => setField('confirmPassword', e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder="再次输入密码"
            />
            {errors.confirmPassword && <p className="mt-1 text-xs text-red-500">{errors.confirmPassword}</p>}
          </div>

          <div>
            <label className="text-xs text-sub">姓名</label>
            <input
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder="选填"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-sub">学段</label>
              <select
                value={form.stage}
                onChange={(e) => {
                  const stage = e.target.value
                  setForm((f) => ({ ...f, stage, enrollYear: yearMap[stage][yearMap[stage].length - 1] }))
                }}
                className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              >
                {stages.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-sub">入学年份</label>
              <select
                value={form.enrollYear}
                onChange={(e) => setField('enrollYear', e.target.value)}
                className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              >
                {yearMap[form.stage].map((y) => <option key={y} value={y}>{y} 年</option>)}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 h-10 w-full rounded-lg bg-primary text-sm text-white hover:opacity-90 disabled:opacity-60"
          >
            {loading ? '注册中…' : '创建账号'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-sub">
          已有账号？<span onClick={() => navigate('/login')} className="cursor-pointer text-primaryDark">去登录</span>
        </p>
      </div>
      )}
    </div>
  )
}
