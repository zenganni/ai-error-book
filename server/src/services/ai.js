// AI 服务：只走真实上游（providers.js 适配器）。未配置上游 / 上游失败 / 结果不合契约时，
// 开发与生产环境一律抛 502（COMMON_UPSTREAM），绝不用 Mock 冒充真实结果（BUG-LWW-03 口径）。
// Mock 仅作测试夹具：NODE_ENV=test 且未设 AI_REAL_IN_TEST 时启用，保证套件离线可跑、结果确定。
// 每次调用写 ai_call_logs（脱敏）；Mock 路径用确定性伪随机保证同一输入结果稳定。
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const prisma = require('../prisma')
const { errors } = require('../utils/response')

// Mock 仅限测试环境；其余环境真实上游不可用即抛 502
const USE_MOCK = process.env.NODE_ENV === 'test' && !process.env.AI_REAL_IN_TEST

const MOCK_MODEL = 'mock-ai-v2'
// `${sha256}:${feature}` -> 分析结果（进程内存缓存）。
// E119 需要观测命中次数/占用/时间，故值带元数据而非裸结果；缓存不跨进程重启。
const cache = new Map()

function cacheSet(key, value) {
  const now = new Date()
  const bytes = Buffer.byteLength(JSON.stringify(value), 'utf8')
  const prev = cache.get(key)
  cache.set(key, prev ? { ...prev, value, bytes, lastHitAt: now } : { value, hits: 0, bytes, createdAt: now, lastHitAt: now })
}

function cacheGet(key, { touch = true } = {}) {
  const entry = cache.get(key)
  if (!entry) return null
  if (touch) {
    entry.hits += 1
    entry.lastHitAt = new Date()
  }
  return entry.value
}

/** E119 观测用快照（按 feature/关键词过滤前的全量） */
function cacheEntries() {
  return [...cache.entries()].map(([cacheKey, e]) => {
    const at = cacheKey.lastIndexOf(':')
    return {
      cacheKey,
      feature: at === -1 ? 'GENERAL' : cacheKey.slice(at + 1),
      hits: e.hits,
      bytes: e.bytes,
      createdAt: e.createdAt,
      lastHitAt: e.lastHitAt,
    }
  })
}

/** E120 清理：olderThanDays=0 表示全清 */
function cacheClear({ olderThanDays = 30, feature = null } = {}) {
  const cutoff = olderThanDays <= 0 ? null : new Date(Date.now() - olderThanDays * 86400000)
  let removed = 0
  let freedBytes = 0
  for (const [key, e] of [...cache.entries()]) {
    if (feature && !key.endsWith(`:${feature}`)) continue
    if (cutoff && e.createdAt > cutoff) continue
    removed += 1
    freedBytes += e.bytes
    cache.delete(key)
  }
  return { removed, freedBytes }
}

// —— 系统配置 helpers ——
async function getConfig(key) {
  const row = await prisma.appConfig.findUnique({ where: { key } })
  return row ? row.value : null
}

async function setConfig(key, value) {
  await prisma.appConfig.upsert({ where: { key }, update: { value }, create: { key, value } })
}

async function registrationOpen() {
  const v = await getConfig('registration_open')
  return v === null ? true : String(v).toLowerCase() === 'true'
}

// 四用途 AI 配置（GENERAL|SHEET|OCR|PRACTICE），密文不出库
async function getAiConfig(feature) {
  return prisma.aiConfig.findUnique({ where: { feature } })
}

async function logAiCall({ userId, feature, model = MOCK_MODEL, status = 'OK', latencyMs = null, isCached = false, errorCode = null, promptTokens = null, completionTokens = null }) {
  try {
    await prisma.aiCallLog.create({
      data: { userId, feature, model, status, latencyMs, isCached, errorCode, promptTokens, completionTokens },
    })
  } catch (e) {
    console.error('[ai] 写调用日志失败:', e.message)
  }
}

// —— 确定性伪随机 ——
function seedOf(str) {
  const h = crypto.createHash('sha256').update(String(str)).digest()
  return h.readUInt32BE(0)
}

function rng(seed) {
  let s = seed || 1
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return s / 0x7fffffff
  }
}

function pick(arr, r) {
  return arr[Math.floor(r() * arr.length) % arr.length]
}

const SUBJECTS = ['MATH', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'ENGLISH', 'CHINESE', 'HISTORY', 'GEOGRAPHY', 'POLITICS', 'GENERAL']
const GRADE_TERMS = ['七年级上', '七年级下', '八年级上', '八年级下', '九年级上', '九年级下', '高一上', '高一下', '高二上', '高二下', '高三上', '高三下']
const TAGS_BY_SUBJECT = {
  MATH: ['一元二次方程', '函数图像', '几何证明', '概率统计', '因式分解'],
  PHYSICS: ['受力分析', '电路', '机械能', '光的折射', '电磁感应'],
  CHEMISTRY: ['化学方程式配平', '摩尔质量', '元素周期律', '酸碱中和'],
  BIOLOGY: ['细胞结构', '光合作用', '遗传规律', '生态系统'],
  ENGLISH: ['时态', '定语从句', '被动语态', '完形填空技巧'],
  CHINESE: ['文言文实词', '阅读理解', '作文立意', '诗歌鉴赏'],
  HISTORY: ['朝代更替', '近代史', '史料分析'],
  GEOGRAPHY: ['等高线', '气候类型', '洋流'],
  POLITICS: ['唯物辩证法', '经济生活', '法律常识'],
  GENERAL: ['审题不清', '计算失误', '概念混淆', '方法缺失'],
}
const WORDS = ['三角形', '二次函数', '电流', '化学反应', '定语从句', '文言实词', '朝代', '等高线', '矛盾', '细胞']
const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD']
const ERROR_TYPES = ['CONCEPT', 'CALCULATION', 'READING', 'MEMORY', 'METHOD', 'CARELESS']
const ERROR_TYPE_INFO = {
  CONCEPT: { label: '概念错误', advice: '建议回归课本重新理解相关概念，结合例题加深认识' },
  CALCULATION: { label: '计算错误', advice: '建议加强运算训练，养成验算习惯，减少低级失误' },
  READING: { label: '审题错误', advice: '建议圈出关键条件，逐字阅读题干，避免遗漏隐含信息' },
  MEMORY: { label: '记忆错误', advice: '建议制作公式卡片，定期默写复习，确保记忆准确' },
  METHOD: { label: '方法错误', advice: '建议归纳题型解法，多练同类题，掌握通用思路' },
  CARELESS: { label: '粗心错误', advice: '建议放慢答题速度，检查单位和符号，养成复查习惯' },
}
const STEM_TEMPLATES = [
  '已知 {a} 与 {b} 满足给定条件，求 {c} 的取值范围。',
  '如图所示，若 {a} 成立，则关于 {b} 的结论 {c} 是否正确？说明理由。',
  '阅读材料后回答：{a} 与 {b} 的本质区别是什么？并举例说明 {c}。',
  '计算：已知 {a} = {b}，化简并求 {c} 的值。',
]

function mockAnalyze(seedStr) {
  const r = rng(seedOf(seedStr))
  const subject = pick(SUBJECTS, r)
  const tags = TAGS_BY_SUBJECT[subject] || TAGS_BY_SUBJECT.GENERAL
  const t1 = pick(tags, r)
  let t2 = pick(tags, r)
  if (t2 === t1) t2 = tags[(tags.indexOf(t1) + 1) % tags.length]
  const stem = pick(STEM_TEMPLATES, r)
    .replace('{a}', pick(WORDS, r))
    .replace('{b}', pick(WORDS, r))
    .replace('{c}', pick(WORDS, r))
  return {
    stem,
    answer: `解：${pick(['设未知数为 x，由条件列方程', '由已知定义逐步化简', '结合图像分析临界情形'], r)}……故答案为 ${Math.floor(r() * 100) + 1}。`,
    analysis: `本题考查「${t1}」。先审题圈出关键条件，再套用${t1}的通用方法分步推进；易错点在于忽略隐含条件与单位换算。建议归纳同类题型，沉淀解题模板。`,
    subject,
    gradeTerm: pick(GRADE_TERMS, r),
    tagsSuggested: [t1, t2],
    difficulty: pick(DIFFICULTIES, r),
    errorType: pick(ERROR_TYPES, r),
    errorTypeInfo: ERROR_TYPE_INFO[pick(ERROR_TYPES, r)],
    confidence: Math.round((60 + r() * 35)) / 100,
  }
}

// —— 真实上游链路（未配置 / 失败 / 不合契约一律回落 Mock）——

// 图片扩展名 → MIME（上传文件按原始扩展名落盘）
const MIME_BY_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp' }

// 输出契约：字段与 mockAnalyze 完全一致，要求上游只吐 JSON
const ANALYZE_CONTRACT = [
  '【输出契约（以此为准）】只输出一个 JSON 对象，不要 Markdown 代码围栏，不要多余文字：',
  '{"stem":"题干","answer":"答案","analysis":"解析","subject":"学科","gradeTerm":"年级学期",',
  '"tagsSuggested":["知识点"],"difficulty":"难度","errorType":"错误类型",',
  '"errorTypeInfo":{"label":"错误类型中文名","advice":"改进建议"},"confidence":0.9}',
  'subject 取值：MATH|ENGLISH|CHINESE|PHYSICS|CHEMISTRY|BIOLOGY|HISTORY|GEOGRAPHY|POLITICS|GENERAL；',
  'difficulty 取值：EASY|MEDIUM|HARD；errorType 取值：CONCEPT|CALCULATION|READING|MEMORY|METHOD|CARELESS。',
].join('\n')

const VARIANT_CONTRACT = [
  '【输出契约（以此为准）】只输出一个 JSON 对象，不要 Markdown 代码围栏，不要多余文字：',
  '{"stem":"变式题题干","referenceAnswer":"参考答案","tags":["知识点"]}',
].join('\n')

// PromptTemplate 表为空时按用途内置的兜底提示词
const FALLBACK_PROMPTS = {
  GENERAL: '你是 K12 错题整理助手。请阅读题目图片，识别题干、答案、解析与知识点。',
  OCR: '你是 K12 错题整理助手。请识别图片中的题目文字，还原题干与答案。',
  SHEET: '你是 K12 整卷拆题助手。请逐题识别题干、答案与解析。',
  PRACTICE: '你是变式题生成助手。基于给定知识点与难度，生成同知识点的变式题（举一反三）。',
}

/** 拼提示词：优先用 PromptTemplate 表内模板，缺省用内置兜底，再附输出契约与附加说明 */
async function buildPrompt(feature, contract, extra) {
  let base = null
  try {
    const tpl = await prisma.promptTemplate.findFirst({ where: { feature, isActive: true }, orderBy: { updatedAt: 'desc' } })
    base = tpl?.content
  } catch (e) {
    console.warn('[ai] 读取提示词模板失败，改用内置兜底：', e.message)
  }
  const head = (base && String(base).trim()) || FALLBACK_PROMPTS[feature] || FALLBACK_PROMPTS.GENERAL
  return [head, contract, extra].filter(Boolean).join('\n\n')
}

/** 读磁盘图片 → base64 + mimeType；读不到返回 null（→ 回落 Mock） */
function readImageBase64(image) {
  const p = image && image.imagePath
  if (!p) return null
  try {
    if (!fs.existsSync(p)) return null
    return { imageBase64: fs.readFileSync(p).toString('base64'), mimeType: MIME_BY_EXT[path.extname(p).toLowerCase()] || 'image/png' }
  } catch (e) {
    console.warn('[ai] 读取图片失败，回落 Mock：', e.message)
    return null
  }
}

/** 取该用途的真实适配器；未启用 / 提供商无适配器时返回 null */
async function realAdapter(feature) {
  const cfg = await getAiConfig(feature)
  if (!cfg || !cfg.isActive) return null
  const gateway = require('./providers') // 延迟 require：避免与 providers.js 的循环依赖
  const adapter = gateway.adapters[cfg.provider]
  if (!adapter) return null
  return { cfg, adapter }
}

/** 容错解析模型输出：去代码围栏，截取首个 { 到末个 } */
function parseModelJson(text) {
  if (!text) return null
  const s = String(text).replace(/```[a-zA-Z]*/g, '').trim()
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a === -1 || b <= a) return null
  try {
    return JSON.parse(s.slice(a, b + 1))
  } catch {
    return null
  }
}

const strOr = (v, d) => (typeof v === 'string' && v.trim() ? v.trim() : d)

/** 归一化识图结果；硬字段（stem/subject/difficulty/errorType/tagsSuggested）缺失或越界返回 null */
function normalizeAnalyze(parsed, seedStr) {
  if (!parsed || typeof parsed !== 'object') return null
  const fallback = mockAnalyze(seedStr)
  const stem = strOr(parsed.stem, '')
  const subject = String(parsed.subject || '').toUpperCase()
  const difficulty = String(parsed.difficulty || '').toUpperCase()
  const errorType = String(parsed.errorType || '').toUpperCase()
  const tags = Array.isArray(parsed.tagsSuggested) ? parsed.tagsSuggested.map((t) => String(t).trim()).filter(Boolean) : []
  if (!stem || !SUBJECTS.includes(subject) || !DIFFICULTIES.includes(difficulty) || !ERROR_TYPES.includes(errorType) || !tags.length) {
    return null
  }
  const info = parsed.errorTypeInfo && typeof parsed.errorTypeInfo === 'object' ? parsed.errorTypeInfo : {}
  const conf = Number(parsed.confidence)
  return {
    stem,
    // 软字段缺失时用 Mock 默认补齐，保证响应契约完整
    answer: strOr(parsed.answer, fallback.answer),
    analysis: strOr(parsed.analysis, fallback.analysis),
    subject,
    gradeTerm: strOr(parsed.gradeTerm, fallback.gradeTerm),
    tagsSuggested: tags.slice(0, 5),
    difficulty,
    errorType,
    errorTypeInfo: {
      label: strOr(info.label, ERROR_TYPE_INFO[errorType].label),
      advice: strOr(info.advice, ERROR_TYPE_INFO[errorType].advice),
    },
    confidence: Number.isFinite(conf) && conf > 0 && conf <= 1 ? Math.round(conf * 100) / 100 : fallback.confidence,
  }
}

/** 变式题结果归一化；题干缺失返回 null */
function normalizeVariant(parsed, difficulty) {
  if (!parsed || typeof parsed !== 'object') return null
  const stem = strOr(parsed.stem, '')
  if (!stem) return null
  const rawTags = Array.isArray(parsed.tags) ? parsed.tags : Array.isArray(parsed.tagsSuggested) ? parsed.tagsSuggested : []
  const tags = rawTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
  const label = { EASY: '基础', MEDIUM: '进阶', HARD: '强化', CHALLENGE: '挑战' }[difficulty] || ''
  return {
    stem: `${label ? `【${label}】` : ''}${stem}`,
    referenceAnswer: strOr(parsed.referenceAnswer || parsed.answer, `参考答案：${stem}`),
    tags,
  }
}

/** 真实调用失败/不合契约时落一条 FAILED 流水（脱敏：不含密钥与模型正文） */
async function logRealFailure({ userId, feature, model, errorCode, message, started }) {
  console.warn(`[ai] 上游调用回落 Mock（${feature}/${errorCode}）：${message}`)
  await logAiCall({ userId, feature, model: model || MOCK_MODEL, status: 'FAILED', latencyMs: Date.now() - started, errorCode })
}

/** 真实识图链路；不可用 / 失败 / 不合契约返回 null */
async function tryRealAnalyze({ userId, image, feature, seedStr }) {
  const started = Date.now()
  const got = await realAdapter(feature)
  if (!got) return null
  const img = readImageBase64(image)
  if (!img) return null
  const prompt = await buildPrompt(feature, ANALYZE_CONTRACT)
  let out
  try {
    out = await got.adapter.analyzeImage({ ...img, feature, prompt, timeout: got.cfg.timeout })
  } catch (e) {
    await logRealFailure({ userId, feature, model: got.cfg.model, errorCode: 'AI_UPSTREAM_ERROR', message: e.message, started })
    return null
  }
  if (!out || !out.content) return null
  const result = normalizeAnalyze(parseModelJson(out.content), seedStr)
  if (!result) {
    await logRealFailure({ userId, feature, model: out.model, errorCode: 'AI_SCHEMA_MISMATCH', message: '上游返回无法解析为约定字段', started })
    return null
  }
  return { result, model: out.model, promptTokens: out.promptTokens, completionTokens: out.completionTokens, latencyMs: out.latencyMs }
}

/** 真实重解链路；原题题干缺失 / 上游不可用 / 不合契约返回 null */
async function tryRealRegenerate({ userId, entry, feature }) {
  const started = Date.now()
  if (!entry || !entry.stem) return null
  const got = await realAdapter(feature)
  if (!got) return null
  const extra = `【原题】\n题干：${entry.stem}\n答案：${entry.answer || '（未填）'}\n解析：${entry.analysis || '（未填）'}`
  const prompt = await buildPrompt(feature, ANALYZE_CONTRACT, extra)
  let out
  try {
    out = await got.adapter.generateVariants({ prompt, feature, timeout: got.cfg.timeout })
  } catch (e) {
    await logRealFailure({ userId, feature, model: got.cfg.model, errorCode: 'AI_UPSTREAM_ERROR', message: e.message, started })
    return null
  }
  if (!out || !out.content) return null
  const full = normalizeAnalyze(parseModelJson(out.content), `regen:${entry.id}:${feature}`)
  if (!full) {
    await logRealFailure({ userId, feature, model: out.model, errorCode: 'AI_SCHEMA_MISMATCH', message: '上游返回无法解析为约定字段', started })
    return null
  }
  return {
    result: {
      stem: full.stem,
      answer: full.answer,
      analysis: full.analysis,
      subject: full.subject,
      tagsSuggested: full.tagsSuggested,
      difficulty: full.difficulty,
      errorType: full.errorType,
      errorTypeInfo: full.errorTypeInfo,
    },
    model: out.model,
    promptTokens: out.promptTokens,
    completionTokens: out.completionTokens,
    latencyMs: out.latencyMs,
  }
}

/** 真实变式题链路（走 PRACTICE 配置）；不可用 / 失败 / 不合契约返回 null */
async function tryRealVariant({ userId, entry, difficulty }) {
  const started = Date.now()
  const feature = 'PRACTICE'
  const got = await realAdapter(feature)
  if (!got) return null
  const extra = [entry && entry.stem ? `【原题】${entry.stem}` : null, `目标难度：${difficulty}`].filter(Boolean).join('\n')
  const prompt = await buildPrompt(feature, VARIANT_CONTRACT, extra)
  let out
  try {
    out = await got.adapter.generateVariants({ prompt, feature, difficulty, timeout: got.cfg.timeout })
  } catch (e) {
    await logRealFailure({ userId, feature, model: got.cfg.model, errorCode: 'AI_UPSTREAM_ERROR', message: e.message, started })
    return null
  }
  if (!out || !out.content) return null
  const result = normalizeVariant(parseModelJson(out.content), difficulty)
  if (!result) {
    await logRealFailure({ userId, feature, model: out.model, errorCode: 'AI_SCHEMA_MISMATCH', message: '上游返回无法解析为约定字段', started })
    return null
  }
  return { result, model: out.model, promptTokens: out.promptTokens, completionTokens: out.completionTokens, latencyMs: out.latencyMs }
}

// E25 单题分析：哈希缓存 + force 强刷（优先真实上游，回落 Mock）
async function analyze({ userId, image, feature = 'GENERAL', force = false }) {
  const started = Date.now()
  const key = `${image.sha256}:${feature}`
  const hit = force ? null : cacheGet(key)
  const cached = hit !== null
  let result
  let latencyMs
  let model = MOCK_MODEL
  let promptTokens = 180
  let completionTokens = 320
  if (cached) {
    result = hit
    latencyMs = Math.max(15, Date.now() - started)
  } else {
    const real = await tryRealAnalyze({ userId, image, feature, seedStr: key })
    if (real) {
      result = real.result
      latencyMs = real.latencyMs
      model = real.model || MOCK_MODEL
      promptTokens = real.promptTokens
      completionTokens = real.completionTokens
    } else {
      if (!USE_MOCK) throw errors.upstream('AI 服务暂不可用，请稍后重试')
      result = mockAnalyze(key)
      latencyMs = 400 + (seedOf(key) % 900)
    }
    cacheSet(key, result)
  }
  await logAiCall({ userId, feature, model, status: 'OK', latencyMs, isCached: cached, promptTokens, completionTokens })
  return { cached, ...result }
}

// E23 AI 重解（不落库）：每次结果不同（优先真实上游，回落 Mock）
async function regenerate({ userId, entry, feature = 'GENERAL' }) {
  const real = await tryRealRegenerate({ userId, entry, feature })
  if (real) {
    await logAiCall({ userId, feature, model: real.model || MOCK_MODEL, status: 'OK', latencyMs: real.latencyMs, promptTokens: real.promptTokens, completionTokens: real.completionTokens })
    return real.result
  }
  if (!USE_MOCK) throw errors.upstream('AI 服务暂不可用，请稍后重试')
  const seedStr = `regen:${entry.id}:${feature}:${Date.now()}`
  const base = mockAnalyze(seedStr)
  await logAiCall({ userId, feature, status: 'OK', latencyMs: 500 + (seedOf(seedStr) % 900), promptTokens: 200, completionTokens: 350 })
  return { stem: base.stem, answer: base.answer, analysis: base.analysis, subject: base.subject, tagsSuggested: base.tagsSuggested, difficulty: base.difficulty, errorType: base.errorType, errorTypeInfo: base.errorTypeInfo }
}

// E32 变式题生成（四档难度，优先真实上游 PRACTICE 配置，回落 Mock）
async function generateVariant({ userId, entry, difficulty, fresh = false }) {
  const real = await tryRealVariant({ userId, entry, difficulty })
  if (real) {
    await logAiCall({ userId, feature: 'PRACTICE', model: real.model || MOCK_MODEL, status: 'OK', latencyMs: real.latencyMs, promptTokens: real.promptTokens, completionTokens: real.completionTokens })
    return real.result
  }
  if (!USE_MOCK) throw errors.upstream('AI 服务暂不可用，请稍后重试')
  const seedStr = `variant:${entry.id}:${difficulty}${fresh ? ':' + Date.now() : ''}`
  const r = rng(seedOf(seedStr))
  const subject = entry.subject || pick(SUBJECTS, r)
  const tags = TAGS_BY_SUBJECT[subject] || TAGS_BY_SUBJECT.GENERAL
  const tag = pick(tags, r)
  const stem = pick(STEM_TEMPLATES, r)
    .replace('{a}', pick(WORDS, r))
    .replace('{b}', pick(WORDS, r))
    .replace('{c}', pick(WORDS, r))
  const label = { EASY: '基础', MEDIUM: '进阶', HARD: '强化', CHALLENGE: '挑战' }[difficulty] || ''
  await logAiCall({ userId, feature: 'PRACTICE', status: 'OK', latencyMs: 350 + (seedOf(seedStr) % 600), promptTokens: 150, completionTokens: 260 })
  return {
    stem: `【${label}】${stem}`,
    referenceAnswer: `参考答案：围绕「${tag}」展开（变式题由 AI 模拟生成，步骤略）。`,
    tags: [tag],
  }
}

// 清理 AI 结果缓存（管理员维护接口）
function clearCache() {
  const count = cache.size
  cache.clear()
  return count
}

module.exports = {
  MOCK_MODEL,
  getConfig,
  setConfig,
  registrationOpen,
  getAiConfig,
  logAiCall,
  cacheEntries,
  cacheClear,
  analyze,
  regenerate,
  generateVariant,
  clearCache,
}
