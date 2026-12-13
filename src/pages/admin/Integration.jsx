import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'

/**
 * D38 外部集成
 * 本期后端没有集成配置与 Webhook 端点（缺口 G-24），因此卡片只表达接入状态、不提供假连接按钮；
 * 下方表格改为读 E77 系统日志，展示真实发生过的系统事件。
 */
const CATALOG = [
  { name: '飞书 / Lark', desc: '支持班级通知、作业提醒' },
  { name: '钉钉', desc: '组织架构与消息通知' },
  { name: '企业微信', desc: '同步通讯录与作业' },
  { name: '学校 SSO', desc: '统一身份认证' },
]

export default function Integration() {
  const navigate = useNavigate()
  const [level, setLevel] = useState('')
  const logs = useMemo(() => store.getLogs({ level: level || undefined }).slice(0, 20), [level])

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">外部集成</h1>
      <p className="mt-3 text-[12px] text-sub">连接外部平台，扩展通知与数据同步能力。</p>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {CATALOG.map((it) => (
          <div key={it.name} className="rounded-lg12 border border-line bg-surface p-6">
            <div className="flex items-center justify-between">
              <div className="text-[15px] font-semibold text-ink">{it.name}</div>
              <span className="flex h-[26px] items-center rounded-md bg-muted px-2.5 text-[11px] text-sub">未接入</span>
            </div>
            <p className="mt-2 text-[12px] text-sub">{it.desc}</p>
            <p className="mt-4 text-[11px] text-sub">本期无对应服务端端点，接入后此处置为可管理。</p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-lg12 border border-line bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[15px] font-semibold text-ink">系统事件记录</div>
          <div className="flex items-center gap-3">
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="h-9 rounded-md border border-line bg-surface px-3 text-[12px] outline-none"
            >
              <option value="">全部级别</option>
              {['INFO', 'WARN', 'ERROR'].map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <button onClick={() => navigate('/admin/maintain')} className="h-9 rounded-lg border border-line bg-surface px-4 text-[12px] text-ink hover:bg-canvas">
              查看完整日志
            </button>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-[13px]">
            <thead className="text-[12px] text-sub">
              <tr>{['时间', '级别', '模块', '事件'].map((h) => <th key={h} className="border-b border-line px-4 py-3 font-normal">{h}</th>)}</tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-line">
                  <td className="px-4 py-3 text-sub">{l.createdAt}</td>
                  <td className="px-4 py-3"><span className="rounded-md bg-muted px-2 py-1 text-[11px] text-ink">{l.level}</span></td>
                  <td className="px-4 py-3 text-sub">{l.module}</td>
                  <td className="px-4 py-3 text-ink">{l.content}</td>
                </tr>
              ))}
              {!logs.length && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-[12px] text-sub">暂无系统事件。产生登录、录入、导出等动作后会自动记入。</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
