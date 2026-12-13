/**
 * Service Worker 注册与更新提示
 * - 仅在生产构建注册（开发环境热更新会被缓存干扰）
 * - 检测到新版本时派发 window 事件 'pwa:update-ready'，由 InstallPrompt 提示用户
 */

const UPDATE_EVENT = 'pwa:update-ready'

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  if (!import.meta.env.PROD) return

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        // 已有等待中的新 SW：直接提示更新
        if (reg.waiting) {
          window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: reg }))
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing
          if (!installing) return
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: reg }))
            }
          })
        })
      })
      .catch(() => {
        /* 注册失败不影响主流程 */
      })
  })

  // 新 SW 接管后刷新一次，避免半旧半新
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  })

  // 在线状态变化派发事件，供离线提示条使用
  window.addEventListener('online', () => window.dispatchEvent(new Event('pwa:online')))
  window.addEventListener('offline', () => window.dispatchEvent(new Event('pwa:offline')))
}

/** 请求等待中的 SW 立即接管并刷新 */
export function applyUpdate(reg) {
  if (!reg?.waiting) {
    window.location.reload()
    return
  }
  reg.waiting.postMessage({ type: 'SKIP_WAITING' })
}

export { UPDATE_EVENT }
