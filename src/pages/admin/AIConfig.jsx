import { useEffect, useState } from 'react'
import adminApi from '../../api/admin'
import store from '../../store'
import { useToast } from '../../components/common/Toast'
import { LoadingState } from '../../components/common/States'

/**
 * 管理员端 · AI 服务配置（E65–E67）
 * - GET /api/admin/ai-config → { items: [{feature,provider,endpoint,apiKeyMasked,model,timeout,costLimit,isActive}] }
 * - PATCH /api/admin/ai-config { items } 保存（apiKey 留空表示不修改）
 * - POST /api/admin/ai-config/test { feature } 连通性测试
 * - 四个用途：GENERAL 单题分析 / SHEET 整卷 OCR / OCR 图片识别 / PRACTICE 举一反三
 */

const FEATURES = [
  { key: 'GENERAL', label: '单题分析' },
  { key: 'SHEET', label: '整卷 OCR' },
  { key: 'OCR', label: '图片识别' },
  { key: 'PRACTICE', label: '举一反三' },
]
const PROVIDER_OPTIONS = ['Gemini', 'OpenAI 兼容', 'Azure OpenAI']

const EMPTY_ITEM = {
  feature: 'GENERAL', provider: 'Gemini', endpoint: '', apiKey: '',
  model: '', timeout: 180, costLimit: '', isActive: true,
}

export default function AIConfig() {
  const toast = useToast()
  const [items, setItems] = useState(null)
  const [feature, setFeature] = useState('GENERAL')
  const [form, setForm] = useState(EMPTY_ITEM)
  const [masked, setMasked] = useState(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [results, setResults] = useState(null)

  useEffect(() => {
    let alive = true
    adminApi.getAIConfig()
      .then((r) => {
        if (!alive) return
        setItems(r.items || [])
      })
      .catch((e) => toast.error(e.message || 'AI 配置加载失败'))
    return () => { alive = false }
  }, [])

  // 切换 feature 时载入该用途配置（apiKey 不可回读，留空表示不修改）
  const selectFeature = (key) => {
    const item = (items || []).find((i) => i.feature === key)
    setFeature(key)
    setResults(null)
    setMasked(item?.apiKeyMasked || null)
    setForm({
      feature: key,
      provider: item?.provider || 'Gemini',
      endpoint: item?.endpoint || '',
      apiKey: '',
      model: item?.model || '',
      timeout: item?.timeout ?? 180,
      costLimit: item?.costLimit ?? '',
      isActive: item?.isActive ?? true,
    })
  }

  useEffect(() => { if (items) selectFeature('GENERAL') }, [items])
  // eslint-disable-next-line react-hooks/exhaustive-deps

  const setField = (k, v) => setForm((c) => ({ ...c, [k]: v }))

  const handleSave = async () => {
    const timeout = Number(form.timeout)
    if (!Number.isFinite(timeout) || timeout < 1 || timeout > 600) {
      toast.error('超时时间需在 1–600 秒之间')
      return
    }
    if (form.costLimit !== '' && Number(form.costLimit) < 0) {
      toast.error('费用上限不能为负数')
      return
    }
    setSaving(true)
    const item = {
      feature: form.feature,
      provider: form.provider,
      endpoint: form.endpoint.trim(),
      model: form.model.trim(),
      timeout,
      costLimit: form.costLimit === '' ? null : Number(form.costLimit),
      isActive: !!form.isActive,
    }
    if (form.apiKey.trim()) item.apiKey = form.apiKey.trim()
    try {
      const updated = await adminApi.updateAIConfig([item])
      const row = Array.isArray(updated) ? updated[0] : updated
      if (row) setMasked(row.apiKeyMasked || null)
      // 离线演示时同步本地 store，供学生端 TC-168 超时配置读取
      if (form.feature === 'GENERAL') {
        store.updateAIConfig({
          provider: form.provider, endpoint: item.endpoint, model: item.model,
          timeout, costLimit: item.costLimit ?? 0,
        })
      }
      toast.success('配置已保存')
    } catch (e) {
      toast.error(e.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    setResults(null)
    try {
      const r = await adminApi.testAIConfig(form.feature)
      setResults(r.results || [])
      const okCount = (r.results || []).filter((x) => x.ok).length
      if (okCount > 0) toast.success(`连通性测试完成：${okCount}/${(r.results || []).length} 个提供商可用`)
      else toast.error('所有提供商均不可用')
    } catch (e) {
      toast.error(e.message || '测试失败')
    } finally {
      setTesting(false)
    }
  }

  if (!items) return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">AI 服务配置</h1>
      <div className="mt-6"><LoadingState type="table" rows={2} text="正在加载 AI 配置…" /></div>
    </div>
  )

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">AI 服务配置</h1>
      <p className="mt-3 text-xs text-sub">配置各 AI 用途的提供商、模型与连接参数。</p>

      {/* 用途切换 */}
      <div className="mt-6 flex flex-wrap gap-2">
        {FEATURES.map((f) => (
          <button
            key={f.key}
            onClick={() => selectFeature(f.key)}
            className={`h-9 rounded-lg px-4 text-sm ${feature === f.key ? 'bg-primary text-white' : 'border border-line bg-surface text-sub hover:bg-canvas'}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-xl border border-line bg-surface p-6">
        <h2 className="text-lg font-semibold text-ink">{FEATURES.find((f) => f.key === feature)?.label}</h2>

        <div className="mt-6 flex items-center gap-2">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setField('isActive', e.target.checked)}
            className="h-4 w-4 rounded border-line"
          />
          <label className="text-sm text-ink">启用该 AI 用途</label>
        </div>

        <div className="mt-6">
          <label className="text-xs text-sub">AI 提供商</label>
          <select value={form.provider} onChange={(e) => setField('provider', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary">
            {PROVIDER_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>

        <div className="mt-6">
          <label className="text-xs text-sub">接口端点</label>
          <input value={form.endpoint} onChange={(e) => setField('endpoint', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary" placeholder="https://..." />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <label className="text-xs text-sub">API Key（加密存储）</label>
            <input
              type="password"
              value={form.apiKey}
              onChange={(e) => setField('apiKey', e.target.value)}
              className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary"
              placeholder={masked ? `${masked}（留空则不修改）` : '尚未配置'}
            />
          </div>
          <div>
            <label className="text-xs text-sub">模型</label>
            <input value={form.model} onChange={(e) => setField('model', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary" placeholder="模型名称" />
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <label className="text-xs text-sub">分析超时（秒，1–600）</label>
            <input type="number" min={1} max={600} value={form.timeout} onChange={(e) => setField('timeout', Number(e.target.value))} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary" />
          </div>
          <div>
            <label className="text-xs text-sub">月度费用上限（元，留空不限）</label>
            <input type="number" min={0} value={form.costLimit} onChange={(e) => setField('costLimit', e.target.value)} className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary" />
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <button onClick={handleSave} disabled={saving} className="flex h-10 items-center justify-center rounded-lg bg-primary px-6 text-sm text-white hover:opacity-90 disabled:opacity-60">
            {saving ? '保存中…' : '保存配置'}
          </button>
          <button onClick={handleTest} disabled={testing} className="flex h-10 items-center justify-center rounded-lg border border-line bg-surface px-6 text-sm text-ink hover:bg-canvas disabled:opacity-60">
            {testing ? '测试中…' : '测试连接'}
          </button>
        </div>
      </div>

      {/* 多提供商网关状态（测试结果） */}
      <div className="mt-6 rounded-xl border border-line bg-surface p-6">
        <h2 className="text-lg font-semibold text-ink">多提供商网关状态</h2>
        <p className="mt-2 text-xs text-sub">当前用途：{FEATURES.find((f) => f.key === feature)?.label}；点击"测试连接"检测各提供商。</p>
        {results ? (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {results.map((r) => (
              <div key={r.provider} className={`flex items-center justify-between rounded-lg border p-4 ${r.ok ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
                <div>
                  <div className="text-sm font-medium text-ink">{r.provider}</div>
                  <div className="mt-1 text-xs text-sub">{r.ok ? `延迟 ${r.latencyMs}ms` : (r.error || '不可用')}</div>
                </div>
                <span className={`text-xs ${r.ok ? 'text-green-600' : 'text-red-500'}`}>{r.ok ? '● 可用' : '○ 故障'}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-xs text-sub">尚未测试。</p>
        )}
      </div>
    </div>
  )
}
