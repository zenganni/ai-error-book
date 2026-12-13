import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState } from '../../components/common/States'
import { downloadBlob, downloadText, stampedFilename } from '../../utils/download'

/**
 * D37 维护与日志
 * - 数据备份（90）：立即备份（E116）、备份历史（E80）、下载（E117）、删除（E118）、自动备份配置
 * - 系统重置（91）：确认词 RESET，服务端重置前自动备份（E76）
 * - 缓存清理（92）：缓存大小/条目（E119）、一键清理（E120）、保留期配置（E70/E71）
 * - 系统日志（93）：级别筛选、日期范围、关键词、导出 CSV/JSON、分页（读 E75，清理走 E121）
 */
const LEVELS = ['全部', 'DEBUG', 'INFO', 'WARN', 'ERROR']
const PAGE_SIZE = 20

export default function Maintain() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()

  const [tab, setTab] = useState('backup') // backup | reset | cache | logs
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)

  // 重置
  const [confirmReset, setConfirmReset] = useState(false)

  // 缓存
  const [confirmCache, setConfirmCache] = useState(false)
  const [lastFreed, setLastFreed] = useState(null)

  // 日志筛选
  const [level, setLevel] = useState('全部')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [confirmLogs, setConfirmLogs] = useState(false)

  const config = store.getAppConfig()
  // 重置影响预览只用 E115 的全局计数：管理员自己的练习/复习记录恒为 0，拿本机快照会低估作用面
  const stats = useMemo(() => store.getAdminStats(), [version])
  const backups = useMemo(() => store.getBackups(), [version])
  const cacheStats = useMemo(() => store.getAICacheStats(), [version])
  const cacheRows = useMemo(() => store.getAICache(), [version])

  const logs = useMemo(
    () => store.getLogs({ level, from: from.replace(/-/g, '.'), to: to.replace(/-/g, '.'), keyword }),
    [version, level, from, to, keyword],
  )
  const totalPages = Math.max(1, Math.ceil(logs.length / PAGE_SIZE))
  const pageRows = logs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const refresh = () => setVersion((v) => v + 1)

  // 日志是时效最强的列表：进页面重取一次 E75
  useEffect(() => {
    if (tab !== 'logs') return
    store.refreshLogs().then(refresh).catch(() => null)
  }, [tab])

  const fail = (e) => toast.error(e?.message || t('common.failed'))

  const doBackup = async () => {
    setBusy(true)
    try {
      const item = await store.createBackup({ scope: 'all', format: 'JSON' })
      refresh()
      if (!item) { toast.info(t('admin.backupPending')); return }
      if (item.statusCode === 'FAILED') { fail(new Error(t('admin.backupFailed'))); return }
      if (item.statusCode !== 'DONE') { toast.info(t('admin.backupPending')); return }
      toast.success(t('admin.backupDone', { file: item.filename }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const downloadBackup = async (b) => {
    try {
      const { blob, filename } = await store.downloadBackup(b.id)
      downloadBlob(blob, filename)
      toast.success(t('admin.downloaded', { file: filename }))
    } catch (e) {
      fail(e)
    }
  }

  const deleteBackup = async (b) => {
    try {
      await store.deleteBackup(b.id)
      refresh()
      toast.success(t('common.success'))
    } catch (e) {
      fail(e)
    }
  }

  const doReset = async () => {
    setBusy(true)
    try {
      // 服务端只在重置前备份真实落盘后才返回 200；产物名与字节数直接回显，不再只说「已备份」
      const backup = await store.resetSystem()
      setConfirmReset(false)
      refresh()
      if (!backup.filename) {
        toast.warning(t('admin.resetNoBackup'))
        return
      }
      toast.success(t('admin.resetDone'))
      toast.info(t('admin.autoBackupCreated', { file: backup.filename }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const doClearCache = async () => {
    setBusy(true)
    try {
      const freed = await store.clearAICache()
      setLastFreed(freed)
      setConfirmCache(false)
      refresh()
      toast.success(t('admin.cacheCleared', { count: freed.entries, size: freed.sizeText }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const setConfigKey = async (patch, note) => {
    try {
      await store.updateAppConfig(patch)
      refresh()
      if (note) toast.info(note)
      else toast.success(t('common.success'))
    } catch (e) {
      fail(e)
    }
  }

  const clearLogs = async () => {
    setBusy(true)
    try {
      // E121 拒绝无条件清空：按当前筛选（级别或截止日期）收敛作用面
      const res = await store.clearLogs({ level, until: to })
      setConfirmLogs(false)
      refresh()
      toast.success(t('admin.logsClearedCount', { count: res?.removed ?? 0 }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  /** E121 只接 level / before 两个条件，且不接受 DEBUG：把筛选换算成可清理范围文案 */
  const clearLevel = level === '全部' ? null : level
  const clearDate = to.replace(/-/g, '.')
  const clearScopeText = clearLevel && to
    ? t('admin.clearLogsScopeBoth', { level: clearLevel, date: clearDate })
    : clearLevel
      ? t('admin.clearLogsScopeLevel', { level: clearLevel })
      : t('admin.clearLogsScopeUntil', { date: clearDate })
  const canClearLogs = Boolean(clearLevel || to) && clearLevel !== 'DEBUG'

  const exportLogs = (format) => {
    const rows = logs.map((l) => ({ 时间: l.createdAt, 级别: l.level, 模块: l.module, 内容: l.content }))
    let text
    if (format === 'csv') {
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const head = ['时间', '级别', '模块', '内容'].join(',')
      text = [head, ...rows.map((r) => [r.时间, r.级别, r.模块, r.内容].map(esc).join(','))].join('\n')
    } else {
      text = JSON.stringify({ exportedAt: new Date().toISOString(), total: rows.length, logs: rows }, null, 2)
    }
    const filename = stampedFilename('aibook-logs', format === 'csv' ? 'csv' : 'json')
    downloadText(filename, text, format === 'csv' ? 'text/csv' : 'application/json')
    toast.success(t('admin.logsExported', { file: filename }))
  }

  const levelClass = (l) =>
    l === 'ERROR' ? 'bg-red-100 text-red-600'
      : l === 'WARN' ? 'bg-tagPink text-primaryDark'
        : l === 'DEBUG' ? 'bg-muted text-sub'
          : 'bg-upload text-primaryDark'

  const tabs = [
    { key: 'backup', label: t('admin.backup') },
    { key: 'reset', label: t('admin.reset') },
    { key: 'cache', label: t('admin.cache') },
    { key: 'logs', label: t('admin.logs') },
  ]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">{t('admin.maintainTitle')}</h1>
      <p className="mt-3 text-[12px] text-sub">{t('admin.maintainSubtitle')}</p>

      <div className="mt-5 inline-flex flex-wrap rounded-lg border border-line bg-surface p-0.5">
        {tabs.map((m) => (
          <button
            key={m.key}
            onClick={() => setTab(m.key)}
            className={`h-8 rounded-md px-3 text-[12px] ${tab === m.key ? 'bg-upload text-primaryDark' : 'text-sub hover:text-ink'}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* ============ 数据备份 ============ */}
      {tab === 'backup' && (
        <>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg12 border border-line bg-surface p-6">
              <div className="text-[15px] font-semibold text-ink">{t('admin.backup')}</div>
              <p className="mt-2 text-[12px] text-sub">{t('admin.backupDesc')}</p>
              <button onClick={doBackup} disabled={busy} className="mt-4 h-9 rounded-lg bg-primary px-4 text-[13px] text-white hover:opacity-90 disabled:opacity-60">
                {busy ? t('admin.backingUp') : t('admin.backupNow')}
              </button>
            </div>
            <div className="rounded-lg12 border border-line bg-surface p-6">
              <div className="text-[15px] font-semibold text-ink">{t('admin.backupAuto')}</div>
              <p className="mt-2 text-[12px] text-sub">{t('admin.autoBackupCron', { cron: config.autoBackupCron })}</p>
              <label className="mt-4 flex items-center gap-2 text-[13px] text-ink">
                <input
                  type="checkbox"
                  checked={!!config.autoBackup}
                  onChange={(e) => setConfigKey({ autoBackup: e.target.checked }, t('admin.autoBackupLocal'))}
                  className="h-4 w-4 accent-primary"
                />
                {config.autoBackup ? t('admin.autoBackupOn') : t('admin.autoBackupOff')}
              </label>
            </div>
            <div className="rounded-lg12 border border-line bg-surface p-6">
              <div className="text-[15px] font-semibold text-ink">{t('admin.backupCount')}</div>
              <div className="mt-1 text-[29px] font-semibold text-ink">{backups.length}</div>
              <p className="mt-1 text-[11px] text-sub">{t('admin.backupKeep')}</p>
            </div>
          </div>

          <div className="mt-6 rounded-lg12 border border-line bg-surface p-6">
            <div className="text-[15px] font-semibold text-ink">{t('admin.backupHistory')}</div>
            {backups.length === 0 ? (
              <EmptyState icon="💾" title={t('admin.noBackup')} desc={t('admin.noBackupDesc')} />
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                  <thead className="text-[12px] text-sub">
                    <tr>
                      {[t('admin.backupType'), t('admin.backupStatus'), t('admin.backupSize'), t('admin.backupTime'), t('common.more')].map((h, i) => (
                        <th key={i} className="border-b border-line px-4 py-3 font-normal">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {backups.map((b) => (
                      <tr key={b.id} className="border-b border-line">
                        <td className="px-4 py-3">
                          <span className={`rounded px-2 py-0.5 text-[11px] ${b.type === '系统' ? 'bg-muted text-sub' : 'bg-upload text-primaryDark'}`}>{b.type}</span>
                        </td>
                        <td className={`px-4 py-3 ${b.statusCode === 'FAILED' ? 'text-red-500' : b.statusCode === 'DONE' ? 'text-success' : 'text-sub'}`}>{b.status}</td>
                        <td className="px-4 py-3 text-sub">{b.sizeBytes != null ? `${(b.sizeBytes / 1024).toFixed(1)} KB` : '—'}</td>
                        <td className="px-4 py-3 text-sub">{b.createdAt}</td>
                        <td className="px-4 py-3">
                          <div className="flex gap-3">
                            <button onClick={() => downloadBackup(b)} disabled={b.statusCode && b.statusCode !== 'DONE'} className="text-[12px] text-primaryDark hover:underline disabled:text-sub disabled:no-underline">{t('admin.backupDownload')}</button>
                            <button onClick={() => deleteBackup(b)} className="text-[12px] text-red-500 hover:underline">{t('common.delete')}</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ============ 系统重置 ============ */}
      {tab === 'reset' && (
        <div className="mt-5 max-w-3xl">
          <div className="rounded-lg12 border border-red-200 bg-red-50 p-6">
            <div className="flex items-center gap-2">
              <span className="text-[18px]">⚠️</span>
              <div className="text-[15px] font-semibold text-red-600">{t('admin.resetTitle')}</div>
            </div>
            <p className="mt-3 text-[13px] text-red-600/90">{t('admin.resetDesc')}</p>
            <ul className="mt-4 list-inside list-disc space-y-1 text-[12px] text-red-600/80">
              <li>{t('admin.resetItem1')}</li>
              <li>{t('admin.resetItem2')}</li>
              <li>{t('admin.resetItem3')}</li>
            </ul>
            <button onClick={() => setConfirmReset(true)} className="mt-5 h-10 rounded-lg bg-red-500 px-5 text-[13px] text-white hover:opacity-90">
              {t('admin.resetStart')}
            </button>
          </div>

          <div className="mt-4 rounded-lg12 border border-line bg-surface p-6">
            <div className="text-[13px] font-semibold text-ink">{t('admin.resetPreview')}</div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-[12px]">
              {[
                [t('admin.totalEntries'), stats.totalEntries],
                [t('admin.totalUsers'), stats.totalUsers],
              ].map(([k, v]) => (
                <div key={k} className="rounded-md bg-canvas p-3">
                  <div className="text-sub">{k}</div>
                  <div className="mt-1 text-[16px] font-semibold text-ink">{v}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-sub">{t('admin.resetKeepUsers')}</p>
            <p className="mt-1 text-[11px] text-sub">{t('admin.resetPreviewNote')}</p>
          </div>
        </div>
      )}

      {/* ============ 缓存清理 ============ */}
      {tab === 'cache' && (
        <div className="mt-5 max-w-3xl">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg12 border border-line bg-surface p-6">
              <div className="text-[12px] text-sub">{t('admin.cacheEntries')}</div>
              <div className="mt-1 text-[29px] font-semibold text-ink">{cacheStats.entries}</div>
            </div>
            <div className="rounded-lg12 border border-line bg-surface p-6">
              <div className="text-[12px] text-sub">{t('admin.cacheSize')}</div>
              <div className="mt-1 text-[29px] font-semibold text-ink">{cacheStats.sizeText}</div>
            </div>
            <div className="rounded-lg12 border border-line bg-surface p-6">
              <div className="text-[12px] text-sub">{t('admin.cacheRetention')}</div>
              <div className="mt-1 text-[29px] font-semibold text-ink">{cacheStats.retentionDays}<span className="ml-1 text-[14px] text-sub">{t('admin.days')}</span></div>
            </div>
          </div>

          <div className="mt-4 rounded-lg12 border border-line bg-surface p-6">
            <div className="text-[13px] font-semibold text-ink">{t('admin.cacheList')}</div>
            {cacheStats.entries === 0 ? (
              <EmptyState icon="🧹" title={t('admin.cacheEmpty')} desc={t('admin.cacheEmptyDesc')} />
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-[13px]">
                  <thead className="text-[12px] text-sub">
                    <tr>
                      {[t('admin.cacheHash'), t('admin.cacheTitle'), t('admin.cacheHits'), t('admin.cacheCreated')].map((h) => (
                        <th key={h} className="border-b border-line px-4 py-3 font-normal">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cacheRows.map((c) => (
                      <tr key={c.id} className="border-b border-line">
                        <td className="px-4 py-3 font-mono text-[11px] text-sub">{c.hash}</td>
                        <td className="px-4 py-3 text-ink">{c.title || '—'}</td>
                        <td className="px-4 py-3 text-sub">{c.hits}</td>
                        <td className="px-4 py-3 text-sub">{c.createdAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button onClick={() => setConfirmCache(true)} disabled={!cacheStats.entries} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90 disabled:opacity-50">
                {t('admin.clearCache')}
              </button>
              <label className="flex items-center gap-2 text-[12px] text-sub">
                {t('admin.cacheRetentionSet')}
                <select
                  value={config.cacheRetentionDays}
                  onChange={(e) => setConfigKey({ cacheRetentionDays: Number(e.target.value) })}
                  className="h-8 rounded-md border border-line bg-surface px-2 text-[12px]"
                >
                  {[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>{t('admin.daysOption', { count: d })}</option>)}
                </select>
              </label>
              {lastFreed && (
                <span className="rounded-md bg-successBg px-3 py-1.5 text-[12px] text-success">
                  {t('admin.lastFreed', { count: lastFreed.entries, size: lastFreed.sizeText })}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============ 系统日志 ============ */}
      {tab === 'logs' && (
        <div className="mt-5">
          <div className="rounded-lg12 border border-line bg-surface p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="text-[12px] text-sub">{t('admin.level')}</label>
                <select value={level} onChange={(e) => { setLevel(e.target.value); setPage(1) }} className="mt-1.5 block h-[38px] rounded-md border border-line bg-surface px-3 text-[13px]">
                  {LEVELS.map((l) => <option key={l} value={l}>{l === '全部' ? t('common.all') : l}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[12px] text-sub">{t('admin.dateRange')}</label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1) }} className="h-[38px] rounded-md border border-line bg-surface px-2 text-[13px]" />
                  <span className="text-sub">~</span>
                  <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} className="h-[38px] rounded-md border border-line bg-surface px-2 text-[13px]" />
                </div>
              </div>
              <div className="min-w-[180px] flex-1">
                <label className="text-[12px] text-sub">{t('common.search')}</label>
                <input
                  value={keyword}
                  onChange={(e) => { setKeyword(e.target.value); setPage(1) }}
                  placeholder={t('admin.logSearchPlaceholder')}
                  className="mt-1.5 h-[38px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none focus:border-primary"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setLevel('全部'); setFrom(''); setTo(''); setKeyword(''); setPage(1) }} className="h-[38px] rounded-md border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">{t('common.reset')}</button>
                <button onClick={() => exportLogs('csv')} className="h-[38px] rounded-md border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">CSV</button>
                <button onClick={() => exportLogs('json')} className="h-[38px] rounded-md border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">JSON</button>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-lg12 border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-sub">{t('common.count', { count: logs.length })}</span>
              <button
                onClick={() => setConfirmLogs(true)}
                disabled={!canClearLogs || busy}
                title={canClearLogs ? undefined : t('admin.clearLogsNeedScope')}
                className="text-[12px] text-red-500 hover:underline disabled:cursor-not-allowed disabled:text-sub disabled:no-underline"
              >
                {t('admin.clearLogs')}
              </button>
            </div>
            {logs.length === 0 ? (
              <EmptyState icon="🗒️" title={t('admin.noLogs')} desc={t('admin.noLogsDesc')} />
            ) : (
              <>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-[13px]">
                    <thead className="text-[12px] text-sub">
                      <tr>
                        {[t('admin.time'), t('admin.level'), t('admin.module'), t('admin.content')].map((h) => (
                          <th key={h} className="border-b border-line px-4 py-3 font-normal">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((l) => (
                        <tr key={l.id} className="border-b border-line">
                          <td className="whitespace-nowrap px-4 py-3 text-sub">{l.createdAt}</td>
                          <td className="px-4 py-3"><span className={`rounded-md px-2 py-1 text-[11px] ${levelClass(l.level)}`}>{l.level}</span></td>
                          <td className="whitespace-nowrap px-4 py-3 text-sub">{l.module}</td>
                          <td className="px-4 py-3 text-ink">{l.content}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-[12px] text-sub">{t('admin.pageOf', { page, total: totalPages })}</span>
                    <div className="flex gap-2">
                      <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="h-8 rounded-md border border-line px-3 text-[12px] text-ink hover:bg-canvas disabled:opacity-40">{t('common.prev')}</button>
                      <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="h-8 rounded-md border border-line px-3 text-[12px] text-ink hover:bg-canvas disabled:opacity-40">{t('common.next')}</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <div className="mt-6">
        <button onClick={() => navigate('/admin')} className="h-10 rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas">{t('admin.overview')}</button>
      </div>

      {/* 重置确认（需输入 RESET） */}
      <ConfirmDialog
        open={confirmReset}
        title={t('admin.resetConfirmTitle')}
        description={t('admin.resetConfirmDesc')}
        danger
        needConfirmWord
        confirmWord="RESET"
        confirmText={t('admin.resetStart')}
        onConfirm={doReset}
        onCancel={() => setConfirmReset(false)}
      />

      {/* 缓存清理确认 */}
      <ConfirmDialog
        open={confirmCache}
        title={t('admin.clearCacheTitle')}
        description={t('admin.clearCacheDesc', { count: cacheStats.entries, size: cacheStats.sizeText })}
        confirmText={t('admin.clearCache')}
        onConfirm={doClearCache}
        onCancel={() => setConfirmCache(false)}
      />

      {/* 日志清理确认：E121 只认 level / before，作用面按当前筛选回显 */}
      <ConfirmDialog
        open={confirmLogs}
        title={t('admin.clearLogsTitle')}
        description={t('admin.clearLogsDesc', { scope: clearScopeText })}
        danger
        confirmText={t('admin.clearLogs')}
        onConfirm={clearLogs}
        onCancel={() => setConfirmLogs(false)}
      />
    </div>
  )
}
