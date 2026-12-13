import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import zh from './locales/zh'
import en from './locales/en'

/**
 * 国际化初始化（react-i18next）
 * - 语言偏好持久化在 localStorage（key: ai-notebook-lang）
 * - 首次访问按浏览器语言自动判定，非中文一律回落英文
 * - 日期/数字本地化辅助函数见文件底部 formatDate / formatNumber
 */
export const LANG_STORAGE_KEY = 'ai-notebook-lang'
export const SUPPORTED_LANGS = ['zh', 'en']
export const DEFAULT_LANG = 'zh'

/** 读取持久化偏好，其次按浏览器语言判定 */
export function resolveInitialLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved && SUPPORTED_LANGS.includes(saved)) return saved
  } catch {
    /* localStorage 不可用时忽略 */
  }
  const nav = typeof navigator !== 'undefined' ? navigator.language || '' : ''
  return nav.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

i18n.use(initReactI18next).init({
  resources: {
    zh: { translation: zh },
    en: { translation: en },
  },
  lng: resolveInitialLang(),
  fallbackLng: DEFAULT_LANG,
  interpolation: { escapeValue: false }, // React 已做转义
  returnNull: false,
})

/** 切换语言并写入偏好 */
export function changeLanguage(lang) {
  if (!SUPPORTED_LANGS.includes(lang)) return
  i18n.changeLanguage(lang)
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang)
  } catch {
    /* 忽略写入失败 */
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  }
}

/** 日期本地化：按当前语言输出 YYYY.MM.DD / MM/DD/YYYY */
export function formatDate(value, lng = i18n.language) {
  if (!value) return ''
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return lng === 'en' ? `${m}/${day}/${y}` : `${y}.${m}.${day}`
}

/** 数字本地化：千分位分隔 */
export function formatNumber(value, lng = i18n.language) {
  const n = Number(value)
  if (Number.isNaN(n)) return String(value ?? '')
  return n.toLocaleString(lng === 'en' ? 'en-US' : 'zh-CN')
}

export default i18n
