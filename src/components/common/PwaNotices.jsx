import { useEffect, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { UPDATE_EVENT, applyUpdate } from '../../pwa/registerServiceWorker'

/**
 * PWA 相关 UI：安装引导、离线降级提示、新版本提示
 * - beforeinstallprompt 仅在满足可安装条件的浏览器触发（Chrome/Edge/Android）
 * - 安装引导关闭后 7 天内不再打扰（localStorage 记录）
 * - 离线/在线状态切换时显示降级提示条
 */

const DISMISS_KEY = 'ai-notebook-install-dismissed'
const DISMISS_DAYS = 7

/** 捕获安装事件；返回 { canInstall, installed, promptInstall } */
export function usePwaInstall() {
  const [deferred, setDeferred] = useState(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault()
      setDeferred(e)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)

    // 已处于 standalone 模式视为已安装
    if (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone) {
      setInstalled(true)
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const promptInstall = useCallback(async () => {
    if (!deferred) return false
    deferred.prompt()
    const { outcome } = await deferred.userChoice
    setDeferred(null)
    return outcome === 'accepted'
  }, [deferred])

  return { canInstall: !!deferred, installed, promptInstall }
}

/** 安装按钮（用于 Header / 个人设置页） */
export function InstallAppButton({ className = '' }) {
  const { t } = useTranslation()
  const { canInstall, installed, promptInstall } = usePwaInstall()
  if (installed || !canInstall) return null

  return (
    <button
      type="button"
      onClick={promptInstall}
      title={t('pwa.installHint')}
      className={`flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[12px] text-ink hover:bg-canvas ${className}`}
    >
      <span aria-hidden>⬇</span>
      {t('pwa.install')}
    </button>
  )
}

/** 全局提示条集合：离线提示 / 更新提示 / 安装引导 */
export default function PwaNotices() {
  const { t } = useTranslation()
  const { canInstall, installed, promptInstall } = usePwaInstall()
  const [offline, setOffline] = useState(!navigator.onLine)
  const [updateReg, setUpdateReg] = useState(null)
  const [dismissed, setDismissed] = useState(() => {
    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0)
      return Date.now() < until
    } catch {
      return false
    }
  })

  useEffect(() => {
    const goOnline = () => setOffline(false)
    const goOffline = () => setOffline(true)
    window.addEventListener('pwa:online', goOnline)
    window.addEventListener('pwa:offline', goOffline)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)

    const onUpdate = (e) => setUpdateReg(e.detail)
    window.addEventListener(UPDATE_EVENT, onUpdate)

    return () => {
      window.removeEventListener('pwa:online', goOnline)
      window.removeEventListener('pwa:offline', goOffline)
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
      window.removeEventListener(UPDATE_EVENT, onUpdate)
    }
  }, [])

  const dismissInstall = () => {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_DAYS * 86400000))
    } catch {
      /* 忽略 */
    }
  }

  return (
    <>
      {offline && (
        <div className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-center text-[12px] text-white">
          <span aria-hidden>📡</span>
          {t('pwa.offline')}
        </div>
      )}

      {updateReg && (
        <div className="flex items-center justify-center gap-3 bg-primary px-4 py-2 text-[12px] text-white">
          <span>{t('pwa.updateReady')}</span>
          <button
            type="button"
            onClick={() => applyUpdate(updateReg)}
            className="rounded border border-white/60 px-2 py-0.5 text-[12px] hover:bg-white/20"
          >
            {t('pwa.updateNow')}
          </button>
        </div>
      )}

      {canInstall && !installed && !dismissed && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-line bg-upload px-4 py-2 text-[12px] text-primaryDark">
          <span>{t('pwa.installHint')}</span>
          <button
            type="button"
            onClick={promptInstall}
            className="rounded bg-primary px-2.5 py-1 text-[12px] text-white hover:opacity-90"
          >
            {t('pwa.install')}
          </button>
          <button
            type="button"
            onClick={dismissInstall}
            aria-label={t('common.close')}
            className="text-primaryDark/70 hover:text-primaryDark"
          >
            ✕
          </button>
        </div>
      )}
    </>
  )
}
