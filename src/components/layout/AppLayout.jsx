import { useState, useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Sidebar from './Sidebar'
import Header from './Header'
import MobileTabBar from './MobileTabBar'
import PwaNotices from '../common/PwaNotices'

/**
 * 应用主布局 AppLayout
 * - PC 端（≥md）：左侧 Sidebar + 右侧 Header + 内容区，可折叠侧边栏
 * - 移动端（<md）：隐藏 Sidebar，顶部菜单条，底部 MobileTabBar；菜单按钮展开抽屉
 * - 全局 PWA 提示条（离线 / 新版本 / 安装引导）
 */
export default function AppLayout() {
  const { t } = useTranslation()
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('ai-notebook-sidebar-collapsed') === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('ai-notebook-sidebar-collapsed', collapsed ? '1' : '0')
    } catch {
      /* 忽略写入失败 */
    }
  }, [collapsed])

  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas text-ink">
      {/* PC 端侧边栏（折叠时隐藏，内容区自动铺满） */}
      {!collapsed && (
        <div className="hidden md:block">
          <Sidebar />
        </div>
      )}

      {/* 移动端侧边抽屉 */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="absolute left-0 top-0 h-full">
            <Sidebar onNavigate={() => setMobileSidebarOpen(false)} />
          </div>
        </div>
      )}

      {/* 右侧主区域 */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* 移动端顶部菜单条（打印时隐藏） */}
        <div className="no-print flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5 md:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="text-lg leading-none text-ink"
            aria-label={t('nav.openMenu')}
          >
            ☰
          </button>
          <span className="text-[15px] font-semibold text-ink">{t('common.appName')}</span>
        </div>

        {/* PC 端侧边栏折叠开关 */}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          className="hidden h-7 w-full items-center border-b border-line bg-surface px-4 text-[11px] text-sub hover:text-ink md:flex"
        >
          {collapsed ? `☰  ${t('nav.expandSidebar')}` : `⟨  ${t('nav.collapseSidebar')}`}
        </button>

        <Header />

        <PwaNotices />

        <main className="flex-1 overflow-auto pb-16 md:pb-0">
          <Outlet />
        </main>
      </div>

      {/* 移动端底部 Tab */}
      <MobileTabBar />
    </div>
  )
}
