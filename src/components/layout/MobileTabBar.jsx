import { useNavigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useRole, ROLES } from '../../context/RoleContext'

/**
 * 移动端底部导航栏 MobileTabBar
 * 对应设计稿 M01 手机底栏。
 * 不同角色展示不同底部 Tab。
 */

const TAB_CONFIG = {
  [ROLES.STUDENT]: [
    { key: 'home', labelKey: 'nav.workbench', shortKey: 'nav.workbench', to: '/student' },
    { key: 'notebook', labelKey: 'nav.notebook', to: '/student/notebook' },
    { key: 'review', labelKey: 'nav.review', to: '/student/review' },
    { key: 'me', labelKey: 'common.settings', to: '/student/profile' },
  ],
  [ROLES.TEACHER]: [
    { key: 'home', labelKey: 'nav.overview', to: '/teacher' },
    { key: 'class', labelKey: 'nav.classMembers', to: '/teacher/class' },
    { key: 'assignment', labelKey: 'nav.assignment', to: '/teacher/assignment' },
    { key: 'me', labelKey: 'common.settings', to: '/teacher/profile' },
  ],
  [ROLES.ADMIN]: [
    { key: 'home', labelKey: 'nav.dashboard', to: '/admin' },
    { key: 'users', labelKey: 'nav.users', to: '/admin/users' },
    { key: 'org', labelKey: 'nav.org', to: '/admin/org' },
    { key: 'me', labelKey: 'common.settings', to: '/admin/profile' },
  ],
}

export default function MobileTabBar() {
  const { t } = useTranslation()
  const { role } = useRole()
  const navigate = useNavigate()
  const location = useLocation()

  const tabs = TAB_CONFIG[role] || []
  const icons = { home: '🏠', notebook: '📚', review: '🔁', class: '👥', assignment: '📝', users: '👤', org: '🏫', me: '⚙️' }

  return (
    <nav className="no-print fixed bottom-0 left-0 right-0 z-50 flex h-[64px] items-center border-t border-line bg-surface md:hidden">
      {tabs.map((tab) => {
        const active = location.pathname === tab.to
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => navigate(tab.to)}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
              active ? 'text-primaryDark' : 'text-sub'
            }`}
          >
            <span className="text-[15px]" aria-hidden>{icons[tab.key]}</span>
            <span className="truncate px-1">{t(tab.labelKey)}</span>
          </button>
        )
      })}
    </nav>
  )
}
