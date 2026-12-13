import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'
import FormulaRenderer from '../../components/common/FormulaRenderer'

/**
 * D49 公式渲染样例与首登改密
 * 样例内容是前端样张（无服务端数据源），渲染走线上同款 FormulaRenderer；
 * 改密提示读 GET /api/users/me 的真实 mustChangePassword 标记，跳转 /change-password 完成 E02/E03。
 */
const SAMPLES = [
  { label: '行内公式', tex: '函数 $f(x) = x^2 - 4x + 3$ 的零点。' },
  { label: '块级公式', tex: '$$f(x) = (x-2)^2 - 1$$' },
  { label: '求根公式', tex: '$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$' },
  { label: '混排', tex: '已知 $a \\neq 0$，则顶点为 $(2, -1)$，最小值为 $-1$。' },
]

export default function FormulaSamples() {
  const navigate = useNavigate()
  const me = store.getMe()
  const [copied, setCopied] = useState('')

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">公式与首登安全</h1>
      <p className="mt-3 text-[12px] text-sub">公式渲染能力与首次登录修改密码提醒。</p>

      <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
        <div className="text-[15px] font-semibold text-ink">公式渲染样例</div>
        <div className="mt-4 space-y-4">
          {SAMPLES.map((s) => (
            <div key={s.label} className="flex flex-col gap-2 rounded-lg bg-canvas p-4 md:flex-row md:items-center">
              <span className="w-20 flex-shrink-0 text-[12px] text-sub">{s.label}</span>
              <div className="flex-1 text-[15px] text-ink"><FormulaRenderer content={s.tex} /></div>
              <button
                onClick={() => { setCopied(s.label); navigator.clipboard?.writeText(s.tex).catch(() => null) }}
                className="h-8 shrink-0 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas"
              >
                {copied === s.label ? '已复制' : '复制源码'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-8 rounded-lg12 border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <div className="text-[15px] font-semibold text-ink">首次登录改密提示</div>
          <span className={`flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${me?.mustChangePassword ? 'bg-tagPink text-primaryDark' : 'bg-muted text-ink'}`}>
            {me ? (me.mustChangePassword ? '需修改密码' : '密码已设置') : '未登录'}
          </span>
        </div>
        <p className="mt-2 text-[12px] text-sub">
          {me?.mustChangePassword
            ? '当前账号仍在使用初始密码，下次进入其他页面前需要完成修改。'
            : '当前账号无需强制改密。任何时候都可以在设置中主动更换密码。'}
        </p>
        <button onClick={() => navigate('/change-password')} className="mt-4 h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">
          前往修改密码
        </button>
      </div>
    </div>
  )
}
