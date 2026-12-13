import { useEffect, useState } from 'react'
import parentApi from '../../api/parent'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'

/**
 * 家长端 —— 对接 /api/parents
 * - 绑定码关联学生（只读授权）
 * - 查看孩子学习统计
 * - 家长设置与解绑、学习提醒推送
 */
export default function Parent() {
  const toast = useToast()
  const [bindings, setBindings] = useState([])
  const [bindCode, setBindCode] = useState('')
  const [parentName, setParentName] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [confirmUnbind, setConfirmUnbind] = useState(null)
  const [reminder, setReminder] = useState({ enabled: true, frequency: 'daily', threshold: 3 })
  const [statsMap, setStatsMap] = useState({})

  useEffect(() => { refresh() }, [])

  const refresh = async () => {
    try {
      const res = await parentApi.getBindings()
      const list = res.items || res || []
      setBindings(list)
      // 加载每个孩子的统计
      const map = {}
      await Promise.all(list.map(async (b) => {
        try { map[b.childId] = await parentApi.getChildStats(b.childId) } catch { map[b.childId] = null }
      }))
      setStatsMap(map)
    } catch (e) {
      toast.error(e.message || '加载失败')
    }
  }

  const handleBind = async () => {
    if (!/^\d{6}$/.test(bindCode.trim())) { toast.error('请输入6位绑定码'); return }
    if (!parentName.trim()) { toast.error('请输入家长姓名'); return }
    try {
      await parentApi.bindChild(bindCode.trim(), parentName.trim())
      toast.success('绑定成功')
      setBindCode('')
      refresh()
    } catch (e) {
      toast.error(e.message || '绑定失败')
    }
  }

  const handleUnbind = async () => {
    if (!confirmUnbind) return
    try {
      await parentApi.unbind(confirmUnbind.id)
      toast.success('已解除绑定')
      setConfirmUnbind(null)
      refresh()
    } catch (e) {
      toast.error(e.message || '解绑失败')
    }
  }

  const saveReminder = async () => {
    if (!bindings.length) { toast.error('请先绑定孩子'); return }
    const childId = bindings[0].childId
    try {
      await parentApi.updateReminder(childId, reminder)
      toast.success('设置已保存')
    } catch (e) {
      toast.error(e.message || '保存失败')
    }
  }

  const sendReminder = async () => {
    if (!bindings.length) return
    try {
      const r = await parentApi.sendReminder(bindings[0].childId)
      toast.success(r.message || '提醒已推送')
    } catch (e) {
      toast.error(e.message || '推送失败')
    }
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">家长端</h1>
          <p className="mt-3 text-xs text-sub">查看孩子的学习情况与作业反馈。</p>
        </div>
        <button onClick={() => setShowSettings(!showSettings)} className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas">家长设置</button>
      </div>

      {showSettings && (
        <div className="mt-6 rounded-xl border border-primary bg-upload p-6">
          <h2 className="text-base font-semibold text-ink">家长设置</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="text-xs text-sub">家长姓名</label>
              <input value={parentName} onChange={(e) => setParentName(e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none" placeholder="请输入家长姓名" />
            </div>
            <div className="flex items-end">
              <button onClick={saveReminder} className="h-[42px] rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">保存</button>
            </div>
          </div>
          <div className="mt-6 border-t border-line pt-6">
            <h3 className="text-sm font-semibold text-ink">学习提醒推送</h3>
            <div className="mt-4 space-y-4">
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={reminder.enabled} onChange={(e) => setReminder({ ...reminder, enabled: e.target.checked })} className="h-4 w-4 accent-primary" />
                开启学习提醒推送
              </label>
              <div>
                <label className="text-xs text-sub">推送频率</label>
                <select value={reminder.frequency} onChange={(e) => setReminder({ ...reminder, frequency: e.target.value })} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none">
                  <option value="daily">每日推送</option>
                  <option value="weekly">每周推送</option>
                  <option value="off">关闭</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-sub">未复习告警阈值（连续天数）</label>
                <input type="number" min={1} max={30} value={reminder.threshold} onChange={(e) => setReminder({ ...reminder, threshold: Number(e.target.value) })} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none" />
              </div>
              <p className="text-xs text-sub">推送内容：孩子待复习题数、本周新增错题数、最新作业状态。连续 {reminder.threshold} 天未复习将发送告警。</p>
              <button onClick={sendReminder} className="h-9 rounded-lg border border-primary bg-surface px-4 text-sm text-primaryDark hover:bg-canvas">立即发送测试提醒</button>
            </div>
          </div>
        </div>
      )}

      {bindings.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4">
          {bindings.map((b) => {
            const s = statsMap[b.childId] || {}
            return (
              <div key={b.id} className="rounded-xl border border-line bg-surface p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-base font-semibold text-ink">{b.childName}</div>
                    <div className="mt-1 text-xs text-sub">绑定于 {b.createdAt ? new Date(b.createdAt).toLocaleDateString() : '-'}</div>
                  </div>
                  <button onClick={() => setConfirmUnbind(b)} className="h-9 rounded-lg border border-red-200 bg-surface px-4 text-sm text-red-500 hover:bg-red-50">解除绑定</button>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-4">
                  <div className="rounded-lg bg-canvas p-4 text-center">
                    <div className="text-xs text-sub">错题总量</div>
                    <div className="mt-1 text-2xl font-semibold text-ink">{s.total ?? 0}</div>
                  </div>
                  <div className="rounded-lg bg-canvas p-4 text-center">
                    <div className="text-xs text-sub">已掌握率</div>
                    <div className="mt-1 text-2xl font-semibold text-ink">{s.masteredRate ?? 0}%</div>
                  </div>
                  <div className="rounded-lg bg-canvas p-4 text-center">
                    <div className="text-xs text-sub">今日待复习</div>
                    <div className="mt-1 text-2xl font-semibold text-ink">{s.todayReview ?? 0}</div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-6 rounded-xl border border-line bg-surface p-6">
        <div className="text-base font-semibold text-ink">绑定孩子</div>
        <p className="mt-2 text-xs text-sub">请向学生获取6位绑定码（24小时内有效），输入后完成关联。一个家长可绑定多个孩子。</p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input value={parentName} onChange={(e) => setParentName(e.target.value)} className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary sm:w-[160px]" placeholder="家长姓名" />
          <input
            value={bindCode}
            onChange={(e) => setBindCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            className="h-[42px] flex-1 rounded-md border border-line bg-surface px-3 text-sm tracking-[0.3em] outline-none focus:border-primary"
            placeholder="请输入6位绑定码"
          />
          <button onClick={handleBind} className="h-10 rounded-lg bg-primary px-5 text-sm text-white hover:opacity-90">绑定</button>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmUnbind}
        title="解除绑定？"
        description={`确定解除与「${confirmUnbind?.childName}」的绑定吗？解绑后将无法查看该孩子的学习数据。`}
        confirmText="确认解绑"
        danger
        onConfirm={handleUnbind}
        onCancel={() => setConfirmUnbind(null)}
      />
    </div>
  )
}
