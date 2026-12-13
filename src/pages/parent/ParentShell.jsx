import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import store from '../../store'
import { EmptyState } from '../../components/common/States'

/**
 * 家长只读视图外壳（清单 104/105/106 共用）
 * - 孩子切换取自家长绑定（只读授权）
 * - 三个页签：学习统计 / 复习进度 / 作业情况
 */
const TABS = [
  { key: 'stats', to: '/parent/stats', labelKey: 'parentView.tabStats' },
  { key: 'review', to: '/parent/review', labelKey: 'parentView.tabReview' },
  { key: 'homework', to: '/parent/homework', labelKey: 'parentView.tabHomework' },
]

export default function ParentShell({ tab, children }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const kids = useMemo(() => store.getParentChildren(), [])
  const active = Number(params.get('child')) || kids[0]?.childId
  const current = kids.find((c) => c.childId === active) || kids[0]

  const goTab = (to) => navigate(current ? `${to}?child=${current.childId}` : to)
  const switchChild = (id) => {
    const next = new URLSearchParams(params)
    next.set('child', String(id))
    setParams(next, { replace: true })
  }

  if (!kids.length) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <h1 className="text-[27px] font-semibold leading-none text-ink">{t('parentView.title')}</h1>
        <p className="mt-3 text-[12px] text-sub">{t('parentView.subtitle')}</p>
        <EmptyState
          icon="👪"
          title={t('parentView.noChild')}
          desc={t('parentView.noChildDesc')}
          action={t('parentView.goBind')}
          onAction={() => navigate('/parent')}
        />
      </div>
    )
  }

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">{t('parentView.title')}</h1>
          <p className="mt-3 text-[12px] text-sub">{t('parentView.subtitle')}</p>
        </div>
        <span className="flex h-[26px] items-center rounded-md bg-muted px-2.5 text-[11px] text-primaryDark">{t('homework.readonly')}</span>
      </div>

      {/* 孩子切换 */}
      <div className="mt-5 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-sub">{t('parentView.childLabel')}</span>
        {kids.map((c) => (
          <button
            key={c.id}
            onClick={() => switchChild(c.childId)}
            className={`h-9 rounded-lg px-4 text-[13px] transition-colors ${
              current?.childId === c.childId ? 'bg-primary text-white' : 'border border-line bg-surface text-ink hover:bg-canvas'
            }`}
          >
            {c.childName}
          </button>
        ))}
      </div>

      {/* 页签 */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-line">
        {TABS.map((item) => {
          const on = item.key === tab
          return (
            <button
              key={item.key}
              onClick={() => goTab(item.to)}
              className={`-mb-px h-10 border-b-2 px-4 text-[13px] transition-colors ${
                on ? 'border-primary text-primaryDark' : 'border-transparent text-sub hover:text-ink'
              }`}
            >
              {t(item.labelKey)}
            </button>
          )
        })}
      </div>

      <div className="mt-6">{children}</div>

      <p className="mt-8 text-[11px] text-sub">{t('parentView.statusNote')}</p>
    </div>
  )
}

export function useParentChild() {
  const [params] = useSearchParams()
  const kids = store.getParentChildren()
  return Number(params.get('child')) || kids[0]?.childId
}
