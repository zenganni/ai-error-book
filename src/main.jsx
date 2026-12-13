import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { RoleProvider } from './context/RoleContext'
import { StoreVersionProvider } from './store/StoreVersionProvider.jsx'
import { ToastProvider } from './components/common/Toast'
import 'katex/dist/katex.min.css'
import './i18n'
import { registerServiceWorker } from './pwa/registerServiceWorker'
import './index.css'

/**
 * 应用入口
 * - App 内部使用 createBrowserRouter（Data Router），以支持 useBlocker
 * - RoleProvider：提供全局角色状态（学生/教师/管理员/家长）
 * - 401 处理：request.js 在收到 401 时清除会话并广播 auth:unauthorized，
 *   RoleContext 监听后清空登录态，由路由守卫统一跳登录页
 * - ToastProvider：全局提示，挂在 StoreVersionProvider 外 —— 快照换代际会 key 重挂载整树，
 *   提示组件若在树内，登录失败 / 重置完成的 toast 还没渲染就被卸载（TC-419 / TC-511）
 * - StoreVersionProvider：订阅后端快照版本，快照变化时重渲染整棵已挂载的树（ENG-002 §7.4）
 * - i18n：中英文语言包与语言切换（src/i18n）
 * - Service Worker：PWA 离线缓存与更新提示（src/pwa）
 */
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RoleProvider>
      <ToastProvider>
        <StoreVersionProvider>
          <App />
        </StoreVersionProvider>
      </ToastProvider>
    </RoleProvider>
  </React.StrictMode>,
)

// 生产构建下注册 Service Worker；开发环境跳过，避免缓存干扰热更新
registerServiceWorker()
