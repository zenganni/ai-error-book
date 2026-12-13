// 多提供商 AI 网关（ENG-002 §3.8 / 需求行85）
// 统一 AIProvider 接口，四家提供商各一个适配器；支持轮询/权重/主备策略，失败自动切换。
// openai / azure / zhipu 已接真实上游（OpenAI 兼容 chat/completions 协议），
// gemini 本期仍为桩实现（返回 null，由上层按口径抛 502 / 测试走 Mock）。网关路由、策略、失败切换、
// 调用日志与费用统计逻辑保持不变。
// 红线：用途未启用（isActive=false）、未配 apiKey、密钥是旧 bcrypt 密文或解不开时，
//       适配器一律返回 null；ai.js 在开发/生产环境据此抛 502（绝不回落 Mock 冒充真实结果），
//       仅测试环境（NODE_ENV=test 且未设 AI_REAL_IN_TEST）使用 Mock 夹具。
const prisma = require('../prisma')
const ai = require('./ai')
const { decryptSecret } = require('../utils/secretBox')

// 与 ai.js 同口径：Mock 仅限测试环境
const USE_MOCK = process.env.NODE_ENV === 'test' && !process.env.AI_REAL_IN_TEST

const PROVIDERS = ['gemini', 'openai', 'azure', 'zhipu']

// OpenAI 兼容协议族（openai / azure / zhipu）：POST 聊天端点 + Authorization: Bearer（azure 另走 api-key 头）
const DEFAULT_ENDPOINTS = {
  zhipu: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
  openai: 'https://api.openai.com/v1/chat/completions',
  azure: '',
  gemini: '',
}
const DEFAULT_VISION_MODEL = { zhipu: 'glm-4v-plus-0111', openai: 'gpt-4o', azure: 'gpt-4o' }
const DEFAULT_TEXT_MODEL = { zhipu: 'glm-5.3-flash', openai: 'gpt-4o-mini', azure: 'gpt-4o-mini' }
// Azure 需要 api-version 查询串；端点里已带则不重复追加
const AZURE_API_VERSION = process.env.AZURE_API_VERSION || '2024-02-15-preview'
const DEFAULT_MAX_TOKENS = 1024

/** 无可用上游配置时的连通性兜底（沿用原 Mock 行为：90% 成功） */
function mockPing() {
  return { ok: Math.random() > 0.1, latencyMs: 60 + Math.floor(Math.random() * 140), error: null }
}

// —— 统一 AIProvider 接口 ——
// 每个适配器必须实现：analyzeImage / generateVariants / ping（连通性）
// analyzeImage / generateVariants 返回 { content, model, promptTokens, completionTokens, latencyMs }，
// 无可用配置时返回 null（调用方回落 ai.js 的 Mock 结果）。
class OpenAiCompatProvider {
  constructor(name) { this.name = name }

  /** 解析该用途可用的上游配置；不可用时返回 null（→ 回落 Mock） */
  async _config(feature) {
    // 测试环境默认不触达真实上游：套件离线可跑、结果确定；需要真接时设 AI_REAL_IN_TEST=1
    if (process.env.NODE_ENV === 'test' && !process.env.AI_REAL_IN_TEST) return null
    const cfg = await ai.getAiConfig(feature)
    if (!cfg || !cfg.isActive) return null
    if (cfg.provider !== this.name) return null
    let apiKey = null
    try {
      apiKey = decryptSecret(cfg.encryptedApiKey)
    } catch (e) {
      console.warn(`[gateway] ${this.name} 密钥解密失败（${feature}）：${e.message}`)
      return null
    }
    // 未配置密钥，或仍是旧 bcrypt 密文（decryptSecret 返回 null）→ 回落 Mock
    if (!apiKey) return null
    const endpoint = String(cfg.endpoint || DEFAULT_ENDPOINTS[this.name] || '').trim()
    if (!endpoint) return null
    return { apiKey, endpoint, model: String(cfg.model || '').trim(), timeoutMs: (Number(cfg.timeout) || 180) * 1000 }
  }

  /** 真实发一次 chat/completions，返回正文与 usage；失败抛错（由上层回落 Mock） */
  async _chat(config, { messages, model, maxTokens = DEFAULT_MAX_TOKENS }) {
    const headers = { 'Content-Type': 'application/json' }
    const body = { messages, max_tokens: maxTokens }
    let url = config.endpoint
    if (this.name === 'azure') {
      headers['api-key'] = config.apiKey
      if (!/[?&]api-version=/.test(url)) url += `${url.includes('?') ? '&' : '?'}api-version=${AZURE_API_VERSION}`
    } else {
      headers.Authorization = `Bearer ${config.apiKey}`
      body.model = model
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), config.timeoutMs)
    const started = Date.now()
    let res
    let raw
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal })
      raw = await res.text()
    } catch (e) {
      const msg = e.name === 'AbortError' ? `上游请求超时（>${Math.round(config.timeoutMs / 1000)}s）` : `上游请求失败：${e.message}`
      throw new Error(msg)
    } finally {
      clearTimeout(timer)
    }

    let json = null
    try { json = JSON.parse(raw) } catch { /* 非 JSON 响应，下方按状态码报错 */ }
    if (!res.ok || !json || json.error) {
      const detail = json?.error?.message || json?.error?.code || String(raw || '').slice(0, 200)
      throw new Error(`上游响应异常（HTTP ${res.status}）：${detail}`)
    }
    const message = json.choices?.[0]?.message || {}
    // glm-5.3-flash 等模型在短 max_tokens 下 content 为空，正文落在 reasoning_content
    const content = message.content || message.reasoning_content || ''
    return {
      content: String(content),
      model: json.model || model || config.model || '',
      promptTokens: json.usage?.prompt_tokens ?? null,
      completionTokens: json.usage?.completion_tokens ?? null,
      latencyMs: Date.now() - started,
    }
  }

  async analyzeImage({ imageBase64, mimeType, feature = 'GENERAL', prompt, timeout }) {
    const config = await this._config(feature)
    if (!config) return null
    if (timeout) config.timeoutMs = Number(timeout) * 1000
    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: String(prompt || '') },
          { type: 'image_url', image_url: { url: `data:${mimeType || 'image/png'};base64,${imageBase64}` } },
        ],
      },
    ]
    return this._chat(config, { messages, model: config.model || DEFAULT_VISION_MODEL[this.name] })
  }

  async generateVariants({ prompt, feature = 'PRACTICE', timeout }) {
    const config = await this._config(feature)
    if (!config) return null
    if (timeout) config.timeoutMs = Number(timeout) * 1000
    return this._chat(config, {
      messages: [{ role: 'user', content: String(prompt || '') }],
      model: config.model || DEFAULT_TEXT_MODEL[this.name],
      maxTokens: 1536,
    })
  }

  /** 连通性：配了可用上游就真发一次极小的 chat 请求；未配置则如实报不可用（Mock 仅限测试） */
  async ping(feature = 'GENERAL') {
    const config = await this._config(feature)
    if (!config) return USE_MOCK ? mockPing() : { ok: false, latencyMs: 0, error: '未配置可用上游' }
    const started = Date.now()
    try {
      await this._chat(config, {
        messages: [{ role: 'user', content: 'ping' }],
        model: config.model || DEFAULT_TEXT_MODEL[this.name],
        maxTokens: 1,
      })
      return { ok: true, latencyMs: Date.now() - started, error: null }
    } catch (e) {
      return { ok: false, latencyMs: Date.now() - started, error: e.message }
    }
  }
}

// Gemini：本期未接真实上游，桩实现（一律返回 null → 上层按口径抛 502 / 测试走 Mock）
class GeminiStubProvider {
  constructor(name) { this.name = name }
  async analyzeImage() { return null }
  async generateVariants() { return null }
  async ping() { return USE_MOCK ? mockPing() : { ok: false, latencyMs: 0, error: 'gemini 未接真实上游' } }
}

const adapters = Object.fromEntries(
  PROVIDERS.map((p) => [p, p === 'gemini' ? new GeminiStubProvider(p) : new OpenAiCompatProvider(p)])
)

// —— 调用流水与费用统计 ——
async function logCall({ userId, feature, provider, model, status, latencyMs, isCached = false, cost = 0, errorCode = null }) {
  try {
    await prisma.aiCallLog.create({
      data: { userId, feature, model: `${provider}/${model}`, status, latencyMs, isCached, errorCode },
    })
    // 费用统计：写入 app_config 累计值（简化，二期可换专门表）
    if (cost > 0) {
      const key = `ai_cost_${new Date().toISOString().slice(0, 7)}`
      const row = await prisma.appConfig.findUnique({ where: { key } })
      const cur = row ? Number(row.value) || 0 : 0
      await prisma.appConfig.upsert({ where: { key }, update: { value: String(cur + cost) }, create: { key, value: String(cost) } })
    }
  } catch (e) {
    console.error('[gateway] 日志失败:', e.message)
  }
}

// —— 费用上限校验 ——
async function checkCostLimit(feature) {
  const cfg = await ai.getAiConfig(feature)
  if (!cfg || cfg.costLimit == null) return { allowed: true }
  const key = `ai_cost_${new Date().toISOString().slice(0, 7)}`
  const row = await prisma.appConfig.findUnique({ where: { key } })
  const used = row ? Number(row.value) || 0 : 0
  return { allowed: used < cfg.costLimit, used, limit: cfg.costLimit }
}

// —— 主备选择：取该 feature 配置的 provider 为主，其余按顺序为备 ——
async function selectProvider(feature, strategy = 'primary-backup') {
  const cfg = await ai.getAiConfig(feature)
  const active = cfg?.isActive ? cfg.provider : 'gemini'
  const order = [active, ...PROVIDERS.filter((p) => p !== active)]
  if (strategy === 'polling') {
    // 轮询：按调用次数取模（用本月累计调用数）
    const row = await prisma.appConfig.findUnique({ where: { key: `ai_calls_${feature}` } })
    const n = row ? Number(row.value) || 0 : 0
    return order[n % order.length]
  }
  if (strategy === 'weight') {
    // 权重：主 2，其余各 1（简化）
    const weights = order.map((p, i) => (i === 0 ? 2 : 1))
    const total = weights.reduce((a, b) => a + b, 0)
    let r = Math.random() * total
    for (let i = 0; i < order.length; i++) { r -= weights[i]; if (r <= 0) return order[i] }
    return order[0]
  }
  return active // primary-backup
}

// —— 带失败切换的执行 ——
async function withFailover(feature, fn) {
  const cfg = await ai.getAiConfig(feature)
  const strategy = cfg?.strategy || 'primary-backup'
  const order = await (async () => {
    const active = cfg?.isActive ? cfg.provider : 'gemini'
    return [active, ...PROVIDERS.filter((p) => p !== active)]
  })()
  const chosen = await selectProvider(feature, strategy)
  const sequence = [chosen, ...order.filter((p) => p !== chosen)]

  let lastErr = null
  for (const provider of sequence) {
    try {
      const adapter = adapters[provider]
      const result = await fn(provider, adapter)
      return { provider, result }
    } catch (e) {
      lastErr = e
      // 主备策略下失败则切下一个；轮询/权重不重试（直接抛）
      if (strategy !== 'primary-backup') break
    }
  }
  throw lastErr || new Error('所有提供商均不可用')
}

// —— 对外统一入口 ——
async function analyze({ userId, image, feature = 'GENERAL', force = false }) {
  const limit = await checkCostLimit(feature)
  if (!limit.allowed) {
    await logCall({ userId, feature, provider: 'gateway', model: '-', status: 'FAILED', errorCode: 'COST_LIMIT_EXCEEDED' })
    const err = new Error('本月 AI 费用已达上限，请联系管理员')
    err.code = 'AI_COST_LIMIT_EXCEEDED'
    throw err
  }
  const { provider } = await withFailover(feature, () => null) // 仅选 provider
  const result = await ai.analyze({ userId, image, feature, force })
  const cost = 0.02 + Math.random() * 0.05 // mock 单次费用
  await logCall({ userId, feature, provider, model: result.subject || 'mock', status: 'OK', latencyMs: result.latencyMs || 500, isCached: result.cached, cost })
  return { ...result, provider }
}

async function regenerate({ userId, entry, feature = 'GENERAL' }) {
  const { provider } = await withFailover(feature, () => null)
  const result = await ai.regenerate({ userId, entry, feature })
  await logCall({ userId, feature, provider, model: 'mock', status: 'OK', latencyMs: 500, cost: 0.01 })
  return { ...result, provider }
}

async function generateVariant({ userId, entry, difficulty, fresh = false }) {
  const { provider } = await withFailover('PRACTICE', () => null)
  const result = await ai.generateVariant({ userId, entry, difficulty, fresh })
  await logCall({ userId, feature: 'PRACTICE', provider, model: 'mock', status: 'OK', latencyMs: 400, cost: 0.03 })
  return { ...result, provider }
}

// —— 连通性测试（逐个提供商） ——
// 该用途配到的提供商真发一次极小请求，其余（无可用配置）沿用 Mock 结果
async function testProviders(feature) {
  const results = []
  for (const p of PROVIDERS) {
    const r = await adapters[p].ping(feature)
    results.push({ provider: p, ok: r.ok, latencyMs: r.latencyMs, error: r.ok ? null : r.error || '模拟超时' })
  }
  return results
}

module.exports = {
  PROVIDERS,
  adapters,
  analyze,
  regenerate,
  generateVariant,
  testProviders,
  checkCostLimit,
}
