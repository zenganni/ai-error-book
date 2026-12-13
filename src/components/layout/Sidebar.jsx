import { useNavigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useRole, ROLES } from '../../context/RoleContext'
import store from '../../store'

/**
 * 侧边导航 Sidebar
 * 根据当前角色渲染不同的菜单（文案走 i18n，key 见 nav.*）：
 * - 学生端：学习工作台、我的错题本、知识点标签、举一反三、复习计划、学习统计、试卷 OCR、班级与作业
 * - 教师端：教学概览、班级与成员、作业管理、提交情况、学情统计
 * - 管理员端：管理概览、AI 配置、用户管理、学校组织、系统维护
 */

// 各角色菜单配置（labelKey 指向 src/i18n 语言包）
const MENU_CONFIG = {
  [ROLES.STUDENT]: [
    { key: 'workbench', labelKey: 'nav.workbench', to: '/student' },
    { key: 'notebook', labelKey: 'nav.notebook', to: '/student/notebook' },
    { key: 'tags', labelKey: 'nav.tags', to: '/student/tags' },
    { key: 'similar', labelKey: 'nav.similar', to: '/student/similar' },
    { key: 'review', labelKey: 'nav.review', to: '/student/review' },
    { key: 'stats', labelKey: 'nav.stats', to: '/student/stats' },
    { key: 'ocr', labelKey: 'nav.ocr', to: '/student/ocr' },
    { key: 'class', labelKey: 'nav.class', to: '/student/class' },
  ],
  [ROLES.TEACHER]: [
    { key: 'overview', labelKey: 'nav.overview', to: '/teacher' },
    { key: 'class', labelKey: 'nav.classMembers', to: '/teacher/class' },
    { key: 'assignment', labelKey: 'nav.assignment', to: '/teacher/assignment' },
    { key: 'submission', labelKey: 'nav.submission', to: '/teacher/submission' },
    { key: 'analytics', labelKey: 'nav.analytics', to: '/teacher/analytics' },
  ],
  [ROLES.ADMIN]: [
    { key: 'dashboard', labelKey: 'nav.dashboard', to: '/admin' },
    { key: 'ai', labelKey: 'nav.ai', to: '/admin/ai' },
    { key: 'users', labelKey: 'nav.users', to: '/admin/users' },
    { key: 'org', labelKey: 'nav.org', to: '/admin/org' },
    { key: 'maintain', labelKey: 'nav.maintain', to: '/admin/maintain' },
  ],
}

function LogoMark() {
  return (
    <div className="flex h-11 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-primaryDark text-white">
      <span className="text-lg font-bold">AI</span>
    </div>
  )
}

export default function Sidebar({ onNavigate }) {
  const { t } = useTranslation()
  const { role } = useRole()
  const navigate = useNavigate()
  const location = useLocation()

  const menu = MENU_CONFIG[role] || []
  const profilePath = `/${role}/profile`
  // 待复习数取 E37 今日队列，版本号取 E05 appVersion；两者服务端没给就不显示，不写本机假值
  const dueCount = store.getTodayReview().remaining
  const appVersion = store.getMe()?.appVersion || ''

  // 判断当前激活项
  const isActive = (to) => {
    if (to === '/student' || to === '/teacher' || to === '/admin') {
      return location.pathname === to
    }
    return location.pathname.startsWith(to)
  }

  const handleClick = (e, to) => {
    e.preventDefault()
    navigate(to)
    onNavigate?.()
  }

  const spaceKey = {
    [ROLES.STUDENT]: 'nav.studentSpace',
    [ROLES.TEACHER]: 'nav.teacherSpace',
    [ROLES.ADMIN]: 'nav.adminSpace',
  }[role]

  return (
    <aside className="no-print flex h-full w-[216px] flex-shrink-0 flex-col border-r border-line bg-surface">
      {/* 品牌区 */}
      <div className="flex items-center gap-2.5 px-5 pt-5">
        <LogoMark />
        <div className="leading-tight">
          <div className="text-[19px] font-semibold text-ink">{t('common.appName')}</div>
          <div className="text-[8px] tracking-wide text-sub">{t('common.tagline')}</div>
        </div>
      </div>

      {/* 分组标题 */}
      <div className="mt-7 px-6 text-[10px] text-sub">{t(spaceKey)}</div>

      {/* 导航列表 */}
      <nav className="mt-3 flex flex-col gap-1 px-4">
        {menu.map((item) => {
          const active = isActive(item.to)
          return (
            <a
              key={item.key}
              href={item.to}
              onClick={(e) => handleClick(e, item.to)}
              className={`relative flex h-[42px] items-center rounded-lg px-3 text-[13px] transition-colors ${
                active ? 'bg-upload text-primaryDark' : 'text-ink hover:bg-upload/60'
              }`}
            >
              {active && (
                <span className="absolute left-0 top-1/2 h-[18px] w-[3px] -translate-y-1/2 rounded-sm bg-primaryDark" />
              )}
              {t(item.labelKey)}
            </a>
          )
        })}
      </nav>

      {/* 复习提醒卡片 */}
      <div className="mx-4 mt-6 rounded-xl bg-muted p-4">
        <div className="text-[13px] font-semibold text-ink">{t('nav.reviewTipTitle')}</div>
        <div className="mt-2 text-[11px] text-sub">{t('nav.reviewTipDesc', { count: dueCount })}</div>
        <a
          href="#D28"
          onClick={(e) => { e.preventDefault(); navigate('/student/review'); onNavigate?.() }}
          className="mt-4 flex h-[30px] items-center justify-center rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas"
        >
          {t('nav.startReview')}
        </a>
      </div>

      {/* 底部 */}
      <div className="mt-auto px-4 pb-4">
        <a
          href="#profile"
          onClick={(e) => { e.preventDefault(); navigate(profilePath); onNavigate?.() }}
          className="flex h-10 items-center justify-center rounded-lg border border-line bg-surface text-[13px] text-ink hover:bg-canvas"
        >
          {t('common.settings')}
        </a>
        <div className="mt-6 text-center text-[9px] text-sub">
          {appVersion ? `v${appVersion} · ` : ''}{t('common.slogan')}
        </div>
      </div>
    </aside>
  )
}
