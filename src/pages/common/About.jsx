import { useEffect, useState } from 'react'
import { metaApi } from '../../api'
import { PageState } from '../../components/common/States'

/**
 * 版本信息页（关于）
 * - 展示后端版本与构建时间
 * - 展示前端版本
 */
export default function About() {
  const [version, setVersion] = useState(null)
  const [health, setHealth] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      metaApi.version().catch(() => null),
      metaApi.health().catch(() => null),
    ]).then(([v, h]) => {
      setVersion(v)
      setHealth(h)
      setLoading(false)
    })
  }, [])

  if (loading) return <PageState loading />

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">关于</h1>
      <p className="mt-3 text-[12px] text-sub">系统版本与运行状态。</p>

      <div className="mt-6 rounded-lg border border-line bg-surface p-6">
        <div className="text-[15px] font-semibold text-ink">版本信息</div>
        <div className="mt-4 space-y-3 text-[13px]">
          <div className="flex justify-between">
            <span className="text-sub">后端版本</span>
            <span className="text-ink">{version?.version || '-'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-sub">构建时间</span>
            <span className="text-ink">{version?.buildAt || '-'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-sub">数据库</span>
            <span className="text-ink">{health?.db || '-'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-sub">服务状态</span>
            <span className={health?.status === 'ok' ? 'text-green-600' : 'text-red-500'}>{health?.status === 'ok' ? '正常' : '异常'}</span>
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-lg border border-line bg-surface p-6">
        <div className="text-[15px] font-semibold text-ink">技术栈</div>
        <div className="mt-4 space-y-2 text-[12px] text-sub">
          <div>前端：React 18 + React Router v6 + Tailwind CSS + Vite</div>
          <div>后端：Express 4 + Prisma + SQLite</div>
          <div>图表：ECharts</div>
        </div>
      </div>
    </div>
  )
}
