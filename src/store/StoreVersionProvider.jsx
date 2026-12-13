import { cloneElement, useEffect, useSyncExternalStore } from 'react'
import { subscribe, getVersion, getEpoch, hydrate } from './index.js'

/**
 * 快照订阅（ENG-002 §7.4）
 * 页面仍是 `store.getX()` 同步直读，缺的只是「快照变了没人重渲染」。
 * - version 变（写透乐观改形）：克隆子元素重渲染，表单草稿与滚动位置保留。
 * - epoch 变（hydrate 灌入、登出清空）：换 key 重挂载。页面大量用
 *   `useMemo(() => store.getX(), [])` 缓存读取，只重渲染不会让它们重算，
 *   登录后仍会显示上一代数据；数据集整体换血时本来就该重建组件树。
 *
 * 挂载时灌一次快照：hydrate 内部先探 /auth/session，未登录即返回空会话、不动缓存。
 * M8 会把触发点搬到登录/登出事件上（Login 是允许改动的三个文件之一）。
 */
export function StoreVersionProvider({ children }) {
  useSyncExternalStore(subscribe, getVersion, getVersion)
  const epoch = useSyncExternalStore(subscribe, getEpoch, getEpoch)
  useEffect(() => {
    hydrate().catch(() => {})
  }, [])
  const list = Array.isArray(children) ? children.filter(Boolean) : [children].filter(Boolean)
  return (
    <>
      {list.map((child, i) => cloneElement(child, { key: `${epoch}:${child.key ?? `s${i}`}` }))}
    </>
  )
}

export default StoreVersionProvider
