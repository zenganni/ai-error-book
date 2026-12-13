import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import StatsCard from '../../components/common/StatsCard'
import { useToast } from '../../components/common/Toast'

/**
 * D46 管理概览 Dashboard
 * - 用户总数 / 活跃数 / 今日新增
 * - 错题总量 / 今日录入
 * - AI 调用次数 / 费用 / 系统健康状态
 * - 近 7 天录入与 AI 调用趋势
 * 全部指标由 E115 单端点承载（§6.13 行 63：本地伪造块已删除）
 */
export default function Dashboard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)

  const stats = useMemo(() => store.getAdminStats(), [version])
  const config = store.getAppConfig()
  const me = store.getMe()
  const maxEntries = Math.max(1, ...stats.trend.map((d) => d.entries))
  const maxAi = Math.max(1, ...stats.trend.map((d) => d.ai))

  const refresh = async () => {
    setBusy(true)
    try {
      await store.refreshAdminOverview()
    } catch (e) {
      toast.error(e?.message || t('common.failed'))
    } finally {
      setBusy(false)
      setVersion((v) => v + 1)
    }
  }

  const cards = [
    { label: t('admin.totalUsers'), value: stats.totalUsers },
    { label: t('admin.activeUsers'), value: stats.activeUsers },
    { label: t('admin.newToday'), value: stats.newToday },
    { label: t('admin.totalEntries'), value: stats.totalEntries },
    { label: t('admin.entriesToday'), value: stats.entriesToday },
    { label: t('admin.aiCalls'), value: stats.aiCalls },
    { label: t('admin.aiCost'), value: `¥${stats.aiCost.toFixed(2)}` },
    { label: t('admin.health'), value: stats.health === 'healthy' ? t('admin.healthy') : t('admin.unhealthy') },
  ]

  const quickLinks = [
    { label: t('nav.ai'), desc: t('admin.quickAi'), to: '/admin/ai', color: 'bg-upload text-primaryDark' },
    { label: t('nav.users'), desc: t('admin.quickUsers'), to: '/admin/users', color: 'bg-muted text-ink' },
    { label: t('nav.org'), desc: t('admin.quickOrg'), to: '/admin/org', color: 'bg-tagPink text-primaryDark' },
    { label: t('nav.maintain'), desc: t('admin.quickMaintain'), to: '/admin/maintain', color: 'bg-upload text-primaryDark' },
  ]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('admin.overview')}</h1>
          <p className="mt-3 text-[12px] text-sub">{t('admin.overviewSubtitle')}</p>
        </div>
        <button onClick={refresh} disabled={busy} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas disabled:opacity-60">
          {t('common.refresh')}
        </button>
      </div>

      {/* 统计卡片 */}
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
        {cards.map((c) => (
          <StatsCard key={c.label} label={c.label} value={c.value} />
        ))}
      </div>

      {/* 近 7 天趋势 */}
      <div className="mt-6 rounded-lg12 border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[15px] font-semibold text-ink">{t('admin.trend7d')}</div>
          <div className="flex items-center gap-4 text-[11px] text-sub">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />{t('admin.entriesToday')}</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primaryDark/40" />{t('admin.aiCalls')}</span>
          </div>
        </div>
        <div className="mt-6 flex h-40 items-end justify-between gap-2 md:gap-4">
          {stats.trend.map((d) => (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-2">
              <div className="flex h-32 w-full items-end justify-center gap-1">
                <div className="w-1/2 rounded-t bg-primary transition-all" style={{ height: `${(d.entries / maxEntries) * 100}%`, minHeight: d.entries ? 4 : 0 }} title={`${t('admin.entriesToday')}: ${d.entries}`} />
                <div className="w-1/2 rounded-t bg-primaryDark/40 transition-all" style={{ height: `${(d.ai / maxAi) * 100}%` }} title={`${t('admin.aiCalls')}: ${d.ai}`} />
              </div>
              <span className="text-[10px] text-sub">{String(d.date).slice(5)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 版本信息 */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg12 border border-line bg-surface p-5">
          <div className="text-[15px] font-semibold text-ink">{t('admin.systemInfo')}</div>
          <dl className="mt-4 space-y-2 text-[12px]">
            {[
              [t('admin.version'), me?.appVersion || '—'],
              [t('admin.registrationOpen'), config.registrationOpen ? t('common.yes') : t('common.no')],
              [t('admin.autoBackup'), `${config.autoBackup ? `${t('common.yes')}（${config.autoBackupCron}）` : t('common.no')} · ${t('admin.autoBackupLocalNote')}`],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between border-b border-line pb-2 last:border-0">
                <dt className="text-sub">{k}</dt>
                <dd className="text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div>
          <div className="text-[15px] font-semibold text-ink">{t('admin.quickManage')}</div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {quickLinks.map((item) => (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className="rounded-lg12 border border-line bg-surface p-5 text-left transition-colors hover:bg-canvas"
              >
                <div className={`inline-flex rounded-md px-2.5 py-1 text-[11px] ${item.color}`}>{item.label}</div>
                <div className="mt-3 text-[12px] text-sub">{item.desc}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
