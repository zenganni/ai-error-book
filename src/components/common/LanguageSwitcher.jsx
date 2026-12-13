import { useTranslation } from 'react-i18next'
import { changeLanguage, SUPPORTED_LANGS } from '../../i18n'

/**
 * 语言切换器 LanguageSwitcher
 * - 中文 / English 两态切换
 * - 偏好写入 localStorage（见 src/i18n/index.js）
 * - 同步更新 <html lang>
 *
 * @param {'segmented'|'compact'} variant 分段控件 / 紧凑下拉
 */
export default function LanguageSwitcher({ variant = 'segmented', className = '' }) {
  const { i18n, t } = useTranslation()
  const current = i18n.language?.startsWith('en') ? 'en' : 'zh'

  const switchTo = (lng) => {
    if (lng === current) return
    changeLanguage(lng)
  }

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={() => switchTo(current === 'zh' ? 'en' : 'zh')}
        title={t('lang.label')}
        aria-label={t('lang.label')}
        className={`flex h-8 items-center rounded-md border border-line bg-surface px-2.5 text-[12px] text-ink hover:bg-canvas ${className}`}
      >
        {current === 'zh' ? 'EN' : '中'}
      </button>
    )
  }

  return (
    <div className={`inline-flex rounded-lg border border-line bg-surface p-0.5 ${className}`} role="group" aria-label={t('lang.label')}>
      {SUPPORTED_LANGS.map((lng) => (
        <button
          key={lng}
          type="button"
          onClick={() => switchTo(lng)}
          aria-pressed={current === lng}
          className={`h-8 rounded-md px-3 text-[12px] transition-colors ${
            current === lng ? 'bg-upload text-primaryDark' : 'text-sub hover:text-ink'
          }`}
        >
          {t(`lang.${lng}`)}
        </button>
      ))}
    </div>
  )
}
