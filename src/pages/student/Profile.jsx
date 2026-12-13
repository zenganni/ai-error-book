import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole, ROLE_META, ROLES } from '../../context/RoleContext'
import { userApi, metaApi } from '../../api'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'

/**
 * D34 个人资料与偏好 / 个人与系统设置
 * - 对接后端 /api/users/me 读取与修改资料
 * - 支持前端视图角色切换（学生/教师/管理员）
 * - 显示真实版本信息
 */
export default function Profile() {
  const navigate = useNavigate()
  const { user, role, meta, logout, switchViewRole, backendRole, updateProfile } = useRole()
  const toast = useToast()
  const [version, setVersion] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: '', stage: '', enrollYear: '' })
  const [emailOpen, setEmailOpen] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')

  useEffect(() => {
    metaApi.version().then((res) => setVersion(res?.version || '')).catch(() => {})
  }, [])

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name || '',
        stage: user.stage || 'SENIOR',
        enrollYear: String(user.enrollYear || 2026),
      })
    }
  }, [user])

  const handleSwitchAccount = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleChangeEmail = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      throw new Error('邮箱格式不正确')
    }
    if (!emailPassword) {
      throw new Error('请输入当前密码')
    }
    await userApi.changeEmail(newEmail.trim(), emailPassword)
    updateProfile({ email: newEmail.trim().toLowerCase() })
    toast.success('邮箱已换绑')
    setNewEmail('')
    setEmailPassword('')
    setEmailOpen(false)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await userApi.update({
        name: form.name,
        stage: form.stage,
        enrollYear: Number(form.enrollYear),
      })
      // 同步全局登录态，让顶栏与个人中心的姓名立即更新（否则需刷新页面）
      updateProfile({ name: form.name, stage: form.stage, enrollYear: Number(form.enrollYear) })
      toast.success('资料已保存')
      setEditing(false)
    } catch (e) {
      toast.error(e.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const canSwitchTo = (r) => {
    if (backendRole === 'ADMIN') return r === ROLES.ADMIN
    return r !== ROLES.ADMIN
  }

  const stageOptions = [
    { value: 'PRIMARY', label: '小学' },
    { value: 'JUNIOR', label: '初中' },
    { value: 'SENIOR', label: '高中' },
    { value: 'COLLEGE', label: '大学' },
  ]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">个人与系统设置</h1>
      <p className="mt-3 text-[12px] text-sub">管理你的基础信息、登录安全与角色身份。</p>

      {/* 当前账号卡片 */}
      <div className="mt-6 rounded-lg border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[15px] font-semibold text-ink">当前登录账号</div>
            <div className="mt-2 text-[13px] text-sub">邮箱：{user?.email || '-'}</div>
            <div className="mt-1 text-[13px] text-ink">身份：{meta.label} · {user?.name || meta.name}</div>
          </div>
          <span className="flex h-[26px] items-center rounded-md bg-upload px-2.5 text-[11px] text-primaryDark">{meta.badge}</span>
        </div>
      </div>

      {/* 角色切换（仅前端视图） */}
      <div className="mt-6 rounded-lg border border-line bg-surface p-6">
        <div className="text-[15px] font-semibold text-ink">切换角色（仅展示）</div>
        <p className="mt-2 text-[12px] text-sub">在当前权限范围内切换前端视图角色。</p>
        <div className="mt-4 flex gap-3">
          {[ROLES.STUDENT, ROLES.TEACHER, ROLES.ADMIN].map((r) => (
            <button
              key={r}
              disabled={!canSwitchTo(r)}
              onClick={() => switchViewRole(r)}
              className={`h-9 rounded-lg px-4 text-[13px] ${
                role === r
                  ? 'bg-primary text-white'
                  : canSwitchTo(r)
                    ? 'bg-canvas text-ink hover:bg-line'
                    : 'bg-gray-100 text-gray-400 cursor-not-allowed'
              }`}
            >
              {ROLE_META[r].label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-line bg-surface p-6">
          <div className="flex items-center justify-between">
            <div className="text-[15px] font-semibold text-ink">基础信息</div>
            <button onClick={() => setEditing(!editing)} className="text-[12px] text-primaryDark">
              {editing ? '取消' : '编辑'}
            </button>
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <label className="text-[12px] text-sub">姓名</label>
              <input
                className="mt-3 h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none"
                value={form.name}
                onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                disabled={!editing}
              />
            </div>
            <div>
              <label className="text-[12px] text-sub">邮箱</label>
              <input
                className="mt-3 h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none"
                value={user?.email || '-'}
                disabled
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-sub">学段</label>
                <select
                  className="mt-3 h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none"
                  value={form.stage}
                  onChange={(e) => setForm(f => ({ ...f, stage: e.target.value }))}
                  disabled={!editing}
                >
                  {stageOptions.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[12px] text-sub">入学年份</label>
                <input
                  className="mt-3 h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none"
                  value={form.enrollYear}
                  onChange={(e) => setForm(f => ({ ...f, enrollYear: e.target.value }))}
                  disabled={!editing}
                  type="number"
                />
              </div>
            </div>
          </div>
          {editing && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="mt-6 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:opacity-90 disabled:opacity-60"
            >
              {saving ? '保存中…' : '保存'}
            </button>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-lg border border-line bg-surface p-6">
            <div className="text-[15px] font-semibold text-ink">登录与安全</div>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-[13px] text-ink">邮箱</span>
              <button onClick={() => setEmailOpen(true)} className="text-[12px] text-primaryDark">换绑</button>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-[13px] text-ink">密码</span>
              <button onClick={() => navigate('/change-password')} className="text-[12px] text-primaryDark">修改</button>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-[13px] text-ink">切换账号</span>
              <button onClick={handleSwitchAccount} className="text-[12px] text-primaryDark">退出并重新登录</button>
            </div>
          </div>
          <div className="rounded-lg border border-line bg-surface p-6">
            <div className="text-[15px] font-semibold text-ink">关于</div>
            <div className="mt-4 space-y-2 text-[12px]">
              <div className="flex justify-between"><span className="text-sub">AI 服务状态</span><span className="text-ink">可用（由管理员配置）</span></div>
              <div className="flex justify-between"><span className="text-sub">应用版本</span><span className="text-ink">{version || 'v2.0'}</span></div>
            </div>
          </div>
        </div>
      </div>

      {/* 换绑邮箱弹窗 */}
      <ConfirmDialog
        open={emailOpen}
        title="换绑邮箱"
        description={`当前邮箱：${user?.email || '-'}\n换绑后将使用新邮箱登录，需验证当前密码。`}
        confirmText="确认换绑"
        cancelText="取消"
        onConfirm={handleChangeEmail}
        onCancel={() => { setEmailOpen(false); setNewEmail(''); setEmailPassword('') }}
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-sub">新邮箱</label>
            <input
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none focus:border-primary"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="请输入新邮箱"
              autoComplete="off"
            />
          </div>
          <div>
            <label className="text-xs text-sub">当前密码</label>
            <input
              type="password"
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-canvas px-3 text-[13px] outline-none focus:border-primary"
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
              placeholder="请输入当前密码"
              autoComplete="current-password"
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  )
}
