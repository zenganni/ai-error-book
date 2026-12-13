import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import routes from './router'
import { UploadProvider } from './context/UploadContext'
import { ErrorBoundary } from './components/common/States'

/**
 * 应用根组件 App
 * 使用 Data Router（createBrowserRouter）渲染路由表，以支持 useBlocker
 * 等仅在 Data Router 下可用的能力。
 * 全局注入：
 * - ErrorBoundary：捕获页面渲染崩溃，提供统一异常页与重试入口
 * - UploadProvider：上传流程上下文
 * （ToastProvider 挂在 main.jsx 的 StoreVersionProvider 之外，避免快照换代重挂载吞掉提示）
 */
const router = createBrowserRouter(routes)

function App() {
  return (
    <ErrorBoundary>
      <UploadProvider>
        <RouterProvider router={router} />
      </UploadProvider>
    </ErrorBoundary>
  )
}

export default App
