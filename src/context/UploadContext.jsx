import { createContext, useContext, useState, useCallback } from 'react'

/**
 * 单题录入流程共享状态
 * 在上传 → 裁剪 → AI分析 → 校对 → 入库 各步骤间传递数据
 * 使用 Context + sessionStorage 持久化（支持刷新恢复）
 */
const UploadContext = createContext(null)

const STORAGE_KEY = 'ai-notebook-upload'

function load() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch { return {} }
}

export function UploadProvider({ children }) {
  const [state, setState] = useState(load())

  const update = useCallback((patch) => {
    setState((prev) => {
      const next = { ...prev, ...patch }
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const reset = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY)
    setState({})
  }, [])

  return (
    <UploadContext.Provider value={{ ...state, update, reset }}>
      {children}
    </UploadContext.Provider>
  )
}

export function useUpload() {
  const ctx = useContext(UploadContext)
  if (!ctx) throw new Error('useUpload must be used within UploadProvider')
  return ctx
}
