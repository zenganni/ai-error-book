import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useRole } from '../../context/RoleContext'
import LanguageSwitcher from '../common/LanguageSwitcher'
import { InstallAppButton } from '../common/PwaNotices'

/**
 * 顶部导航 Header
 * - 左侧：面包屑
 * - 右侧：语言切换、安装入口、用户名、角色标签、退出登录
 * 角色切换入口移至「个人与系统设置」页面。
 */
export default function Header() {
  const { t } = useTranslation()
  const { user, meta, logout } = useRole()
  const navigate = useNavigate()
  const location = useLocation()

  // 根据路径生成面包屑
  const breadcrumb = (() => {
    const p = location.pathname
    if (p.startsWith('/student')) return [t('crumb.study'), t('crumb.entry')]
    if (p.startsWith('/teacher')) return [t('crumb.study'), t('crumb.collab')]
    if (p.startsWith('/admin')) return [t('crumb.study'), t('crumb.settings')]
    if (p.startsWith('/m/')) return [t('crumb.mobile')]
    return [t('crumb.study')]
  })()

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <header className="no-print flex h-16 flex-shrink-0 items-center justify-between border-b border-line bg-surface px-4 md:h-20 md:px-8">
      {/* 面包屑 */}
      <nav className="hidden text-[13px] text-sub md:block">
        {breadcrumb.map((item, i) => (
          <span key={i}>
            {i > 0 && <span className="mx-1.5 text-sub">/</span>}
            <span className={i === breadcrumb.length - 1 ? 'text-ink' : ''}>
              {item}
            </span>
          </span>
        ))}
      </nav>

      {/* 右侧操作区 */}
      <div className="ml-auto flex items-center gap-2 md:gap-3">
        <LanguageSwitcher variant="segmented" className="hidden md:inline-flex" />
        <LanguageSwitcher variant="compact" className="md:hidden" />
        <InstallAppButton className="hidden md:flex" />
        <span className="hidden text-[13px] text-ink md:inline">{user?.name || meta.name}</span>
        <span className="flex h-[26px] items-center rounded-md bg-muted px-2 text-[11px] text-ink">
          {meta.badge}
        </span>
        <button
          type="button"
          onClick={handleLogout}
          className="h-9 rounded-lg border border-line bg-surface px-3 text-[12px] text-ink hover:bg-canvas"
        >
          {t('auth.logout')}
        </button>
      </div>
    </header>
  )
}
