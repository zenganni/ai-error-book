import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'

/**
 * M10 我的（移动端）
 * 身份来自 hydrate 灌入的 E01 /users/me，AI 服务商来自 E70 配置快照。
 */
export default function MMine() {
  const navigate = useNavigate()
  const me = store.getMe()
  const aiConfig = store.getAIConfig()
  const classes = useMemo(() => store.getClassesForStudent(me?.id), [me?.id])
  const bindings = store.getParentBindings()

  const items = [
    { label: '个人资料与密码', path: '/student/profile' },
    { label: '我的班级与作业', path: '/m/assignment' },
    { label: '数据备份与恢复', path: '/student/backup' },
    { label: '我的家长绑定', path: '/parent', hint: bindings.length ? `${bindings.length} 位家长` : '未绑定' },
  ]

  return (
    <div className="px-4 py-5">
      <div className="flex items-center gap-4 rounded-lg12 border border-line bg-surface p-5">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-upload text-[20px] font-semibold text-primaryDark">
          {(me?.name || '同').slice(0, 1)}
        </div>
        <div>
          <div className="text-[16px] font-semibold text-ink">{me?.name || '未登录'}</div>
          <div className="mt-1 text-[12px] text-sub">
            {[me?.stage, me?.grade, classes.length ? classes.map((c) => c.name).join(' / ') : null].filter(Boolean).join(' / ') || '还没有填写学段与班级'}
          </div>
          <div className="mt-1 text-[11px] text-sub">AI 服务由管理员配置 · {aiConfig?.provider || '未配置'}</div>
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-lg12 border border-line bg-surface">
        {items.map((it, i) => (
          <div key={it.label} onClick={() => navigate(it.path)} className={`flex items-center justify-between px-4 py-4 ${i > 0 ? 'border-t border-line' : ''}`}>
            <span className="text-[14px] text-ink">{it.label}</span>
            <span className="flex items-center gap-2 text-[12px] text-sub">
              {it.hint && <span>{it.hint}</span>}
              <span>›</span>
            </span>
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-2">
        <button onClick={() => navigate('/student/profile')} className="h-10 w-full rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">切换语言 / 修改密码</button>
        <button onClick={() => navigate('/login')} className="h-10 w-full rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas">退出登录</button>
      </div>
    </div>
  )
}
