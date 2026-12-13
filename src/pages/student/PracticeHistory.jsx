import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState } from '../../components/common/States'
import { downloadText, stampedFilename } from '../../utils/download'

/**
 * D27 练习历史与汇总
 * - 累计正确率 + 按知识点 / 难度维度统计
 * - 支持逐条删除记录
 * - 清空仅删除练习记录（不影响错题本），清空前可先导出 JSON
 * - 导出 CSV / JSON
 */
export default function PracticeHistory() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()

  const [version, setVersion] = useState(0)
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)

  const stats = useMemo(() => store.getPracticeStats(), [version])
  const records = useMemo(() => store.getPracticeRecords(), [version])
  const refresh = () => setVersion((v) => v + 1)

  const exportFile = (format) => {
    const text = store.exportPracticeRecords(format)
    const filename = stampedFilename('aibook-practice', format === 'csv' ? 'csv' : 'json', new Date())
    downloadText(filename, text, format === 'csv' ? 'text/csv' : 'application/json')
    toast.success(t('practice.exported', { file: filename }))
    return { text, filename }
  }

  const clearAll = async () => {
    try {
      await store.clearPracticeRecords()
      setConfirmClear(false)
      refresh()
      toast.success(t('practice.clearDone'))
    } catch (e) {
      toast.error(e?.message || String(e))
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('practice.historyTitle')}</h1>
          <p className="mt-3 text-[12px] text-sub">
            {t('practice.historySubtitle', { total: stats.total, accuracy: stats.accuracy })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => exportFile('csv')} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">{t('practice.exportCsv')}</button>
          <button onClick={() => exportFile('json')} className="h-10 rounded-lg border border-line bg-surface px-4 text-[13px] text-ink hover:bg-canvas">{t('practice.exportJson')}</button>
          <button onClick={() => setConfirmClear(true)} disabled={!records.length} className="h-10 rounded-lg border border-red-200 bg-surface px-4 text-[13px] text-red-500 hover:bg-red-50 disabled:opacity-40">
            {t('practice.clearHistory')}
          </button>
        </div>
      </div>

      {/* 概览 */}
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: t('practice.totalPractice'), value: stats.total },
          { label: t('practice.accuracy'), value: stats.accuracy },
          { label: t('practice.recent30'), value: stats.recent30 },
          { label: t('practice.streak'), value: t('practice.streakDays', { count: stats.streak }) },
        ].map((c) => (
          <div key={c.label} className="rounded-lg12 border border-line bg-surface p-5">
            <div className="text-[12px] text-sub">{c.label}</div>
            <div className="mt-2 text-[22px] font-semibold text-ink">{c.value}</div>
          </div>
        ))}
      </div>

      {records.length === 0 ? (
        <EmptyState
          icon="📝"
          title={t('practice.noRecord')}
          desc={t('practice.noRecordDesc')}
          action={t('similar.title')}
          onAction={() => navigate('/student/similar')}
        />
      ) : (
        <>
          {/* 维度统计 */}
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg12 border border-line bg-surface p-5">
              <div className="text-[13px] text-ink">{t('practice.byTopic')}</div>
              <table className="mt-3 w-full text-left text-[12px]">
                <thead className="text-sub">
                  <tr>
                    <th className="border-b border-line py-2 font-normal">{t('practice.topic')}</th>
                    <th className="border-b border-line py-2 font-normal">{t('practice.count')}</th>
                    <th className="border-b border-line py-2 font-normal">{t('practice.accuracy')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.topics.map((row) => (
                    <tr key={row.topic}>
                      <td className="border-b border-line py-2 text-ink">{row.topic}</td>
                      <td className="border-b border-line py-2 text-sub">{row.total}</td>
                      <td className="border-b border-line py-2">
                        <span className={`rounded px-1.5 py-0.5 text-[11px] ${row.accuracy >= 60 ? 'bg-successBg text-success' : 'bg-tagPink text-primaryDark'}`}>
                          {row.accuracy}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg12 border border-line bg-surface p-5">
              <div className="text-[13px] text-ink">{t('practice.byDifficulty')}</div>
              <div className="mt-4 space-y-3">
                {stats.difficulties.map((d) => (
                  <div key={d.difficulty}>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-ink">{d.difficulty}</span>
                      <span className="text-sub">{d.total ? `${d.accuracy}%（${d.right}/${d.total}）` : t('practice.noData')}</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${d.total ? d.accuracy : 0}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 明细 */}
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="text-[12px] text-sub">
                <tr>
                  {[t('practice.topic'), t('practice.difficulty'), t('practice.myAnswer'), t('practice.result'), t('practice.date'), ''].map((h, i) => (
                    <th key={i} className="border-b border-line px-4 py-3 font-normal">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} className="border-b border-line">
                    <td className="px-4 py-3 text-ink">{r.topic}</td>
                    <td className="px-4 py-3 text-sub">{r.difficulty}</td>
                    <td className="max-w-[240px] truncate px-4 py-3 text-sub" title={r.myAnswer}>{r.myAnswer || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-md px-2 py-1 text-[11px] ${r.result === '正确' ? 'bg-successBg text-success' : 'bg-tagPink text-primaryDark'}`}>{r.result}</span>
                    </td>
                    <td className="px-4 py-3 text-sub">{r.date}</td>
                    <td className="px-4 py-3">
                      <button onClick={() => setConfirmDelete(r)} className="text-[12px] text-red-500 hover:underline">{t('common.delete')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button onClick={() => navigate('/student/similar')} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">{t('practice.continuePractice')}</button>
      </div>

      {/* 清空确认（不影响错题本） */}
      <ConfirmDialog
        open={confirmClear}
        title={t('practice.clearTitle')}
        description={t('practice.clearDesc')}
        danger
        confirmText={t('practice.clearHistory')}
        cancelText={t('common.cancel')}
        onConfirm={clearAll}
        onCancel={() => setConfirmClear(false)}
      />

      {/* 单条删除 */}
      <ConfirmDialog
        open={!!confirmDelete}
        title={t('practice.deleteOneTitle')}
        description={t('practice.deleteOneDesc', { topic: confirmDelete?.topic, date: confirmDelete?.date })}
        danger
        confirmText={t('common.delete')}
        onConfirm={async () => {
          try {
            await store.deletePracticeRecord(confirmDelete.id)
            setConfirmDelete(null)
            refresh()
            toast.success(t('common.success'))
          } catch (e) {
            toast.error(e?.message || String(e))
          }
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}
