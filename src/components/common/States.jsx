import { Component } from 'react'
import { useNavigate } from 'react-router-dom'

/**
 * 统一页面状态组件集合（三态 + 异常页）
 *
 * 导出清单：
 * - Skeleton        基础骨架块（自定义布局时用）
 * - LoadingState    骨架屏加载态（card / table / list / detail 四种预设）
 * - EmptyState      空数据态（可带操作按钮）
 * - ErrorState      错误态（可带重试按钮）
 * - NetworkError    网络异常快捷组件
 * - PageState       三态统一容器：loading / error / isEmpty / 正常内容 自动切换
 * - ErrorBoundary   渲染错误边界，捕获子组件崩溃，提供重试与回首页入口
 * - NotFound        404 内容（嵌在 AppLayout 内使用）
 * - NotFoundPage    404 全屏页（顶层未匹配路由使用）
 * - ServerError     500 全屏页
 */

/* ------------------------------------------------------------------ */
/* 基础骨架块                                                          */
/* ------------------------------------------------------------------ */

export function Skeleton({ className = '', rounded = 'rounded-md' }) {
  return <div className={`animate-pulse bg-muted ${rounded} ${className}`} />
}

/* ------------------------------------------------------------------ */
/* 空数据态                                                            */
/* ------------------------------------------------------------------ */

export function EmptyState({ icon = '📭', title, desc, action, onAction }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-upload text-3xl">
        {icon}
      </div>
      <h3 className="mt-4 text-lg font-semibold text-ink">{title}</h3>
      {desc && <p className="mt-2 max-w-sm text-sm leading-relaxed text-sub">{desc}</p>}
      {action && (
        <button
          type="button"
          onClick={onAction}
          className="mt-6 h-10 rounded-lg bg-primary px-6 text-sm text-white hover:bg-primaryDark"
        >
          {action}
        </button>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 骨架屏加载态（text 可附加载中文案提示）                                */
/* ------------------------------------------------------------------ */

export function LoadingState({ rows = 3, type = 'card', text = '' }) {
  const label = text ? <div className="mb-4 text-sm text-sub">{text}</div> : null
  // 表格型骨架
  if (type === 'table') {
    return (
      <div>
        {label}
        <div className="space-y-3">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 rounded-lg border border-line bg-surface p-5">
              <Skeleton className="h-12 w-12 shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
              <Skeleton className="hidden h-8 w-16 sm:block" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  // 列表型骨架
  if (type === 'list') {
    return (
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 rounded-lg border border-line bg-surface p-4">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-7 w-20" />
          </div>
        ))}
      </div>
    )
  }

  // 详情型骨架（一大块内容区）
  if (type === 'detail') {
    return (
      <div className="space-y-5 rounded-lg border border-line bg-surface p-6">
        <Skeleton className="h-6 w-1/3" />
        <div className="flex gap-2">
          <Skeleton className="h-6 w-16" />
          <Skeleton className="h-6 w-20" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <Skeleton className="h-40 w-full rounded-lg" />
        <div className="flex justify-end gap-3">
          <Skeleton className="h-10 w-24" />
          <Skeleton className="h-10 w-24" />
        </div>
      </div>
    )
  }

  // 默认卡片网格型骨架
  return (
    <div>
      {label}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="rounded-xl border border-line bg-surface p-6">
            <Skeleton className="h-5 w-2/3" />
            <div className="mt-4 space-y-2">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
            </div>
            <Skeleton className="mt-6 h-10 w-24" />
          </div>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 错误态                                                              */
/* ------------------------------------------------------------------ */

export function ErrorState({
  icon = '⚠️',
  title = '加载失败',
  desc,
  code,
  action = '重新加载',
  onAction,
  secondaryAction,
  onSecondaryAction,
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-3xl">
        {icon}
      </div>
      <h3 className="mt-4 text-lg font-semibold text-ink">{title}</h3>
      {desc && <p className="mt-2 max-w-sm text-sm leading-relaxed text-sub">{desc}</p>}
      {code && <p className="mt-2 text-xs text-sub">错误码：{code}</p>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className="h-10 rounded-lg bg-primary px-6 text-sm text-white hover:bg-primaryDark"
          >
            {action}
          </button>
        )}
        {secondaryAction && (
          <button
            type="button"
            onClick={onSecondaryAction}
            className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas"
          >
            {secondaryAction}
          </button>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 网络异常快捷组件                                                     */
/* ------------------------------------------------------------------ */

export function NetworkError({ onRetry }) {
  return (
    <ErrorState
      icon="📡"
      title="网络连接失败"
      desc="无法连接到服务器，请检查网络连接后重试。"
      action="重新连接"
      onAction={onRetry}
      secondaryAction="返回首页"
      onSecondaryAction={() => { window.location.href = '/' }}
    />
  )
}

/* ------------------------------------------------------------------ */
/* PageState：三态统一容器                                              */
/* ------------------------------------------------------------------ */
/**
 * 用法：
 * <PageState
 *   loading={loading}
 *   error={error}            // Error 对象 / 字符串 / null
 *   isEmpty={list.length === 0}
 *   onRetry={fetchData}
 *   skeletonType="table"
 *   empty={{ icon: '📒', title: '还没有错题本', desc: '...', action: '新建', onAction: ... }}
 * >
 *   正常内容
 * </PageState>
 */
export function PageState({
  loading = false,
  error = null,
  isEmpty = false,
  onRetry,
  skeletonType = 'card',
  skeletonRows = 3,
  empty,
  errorState,
  children,
}) {
  if (loading) {
    return <LoadingState rows={skeletonRows} type={skeletonType} />
  }

  if (error) {
    // 兼容 Error 对象、字符串、后端 { code, message } 信封
    const message =
      typeof error === 'string'
        ? error
        : error?.message || error?.response?.data?.message || '请求失败，请稍后重试'
    const code = error?.code || error?.response?.status
    const isNetwork = /network|failed to fetch|网络/i.test(message)

    return (
      <ErrorState
        icon={isNetwork ? '📡' : '⚠️'}
        title={isNetwork ? '网络连接失败' : '加载失败'}
        desc={message}
        code={code}
        action="重新加载"
        onAction={onRetry}
        secondaryAction="返回首页"
        onSecondaryAction={() => { window.location.href = '/' }}
        {...errorState}
      />
    )
  }

  if (isEmpty) {
    return <EmptyState {...empty} />
  }

  return children
}

/* ------------------------------------------------------------------ */
/* ErrorBoundary：渲染错误边界                                          */
/* ------------------------------------------------------------------ */

// 默认降级 UI（函数组件，可使用路由跳转）
function DefaultBoundaryFallback({ error, reset }) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-3xl">
        💥
      </div>
      <h3 className="mt-4 text-lg font-semibold text-ink">页面开小差了</h3>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-sub">
        页面渲染时发生异常。可以尝试重新加载，若问题持续请联系管理员。
      </p>
      {error?.message && (
        <pre className="mt-4 max-w-lg overflow-auto rounded-lg bg-canvas px-4 py-3 text-left text-xs text-sub">
          {error.message}
        </pre>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="h-10 rounded-lg bg-primary px-6 text-sm text-white hover:bg-primaryDark"
        >
          重试
        </button>
        <button
          type="button"
          onClick={() => { reset(); navigate('/') }}
          className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas"
        >
          返回首页
        </button>
      </div>
    </div>
  )
}

/**
 * ErrorBoundary
 * - 捕获子组件渲染期错误，防止整页白屏
 * - fallback：自定义降级组件，接收 { error, reset }
 * - onError：错误回调（预留：上报后端日志）
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
    this.reset = this.reset.bind(this)
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // 预留：对接后端后调用审计/日志接口上报
    console.error('[ErrorBoundary]', error, info)
    this.props.onError?.(error, info)
  }

  reset() {
    this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    const Fallback = this.props.fallback
    if (Fallback) return <Fallback error={error} reset={this.reset} />
    return <DefaultBoundaryFallback error={error} reset={this.reset} />
  }
}

/* ------------------------------------------------------------------ */
/* 404 / 500 页面                                                      */
/* ------------------------------------------------------------------ */

// 404 内容（嵌在 AppLayout 内使用）
export function NotFound() {
  const navigate = useNavigate()
  return (
    <ErrorState
      icon="🔍"
      title="页面未找到"
      desc="你访问的页面不存在或已被移除。"
      action="返回首页"
      onAction={() => navigate('/')}
    />
  )
}

// 404 全屏页（顶层路由使用，无侧边栏）
export function NotFoundPage() {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-center">
      <div className="text-[72px] font-bold leading-none text-primary">404</div>
      <h3 className="mt-4 text-lg font-semibold text-ink">页面未找到</h3>
      <p className="mt-2 max-w-sm text-sm text-sub">你访问的页面不存在或已被移除。</p>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="mt-6 h-10 rounded-lg bg-primary px-6 text-sm text-white hover:bg-primaryDark"
      >
        返回首页
      </button>
    </div>
  )
}

// 500 全屏页（服务异常 / 顶层致命错误）
export function ServerError({ onRetry }) {
  const navigate = useNavigate()
  const handleReload = onRetry || (() => window.location.reload())
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-3xl">
        ⚠️
      </div>
      <div className="mt-4 text-[48px] font-bold leading-none text-ink">500</div>
      <h3 className="mt-3 text-lg font-semibold text-ink">服务器开小差了</h3>
      <p className="mt-2 max-w-sm text-sm text-sub">
        服务暂时不可用，工程师正在紧急处理，请稍后重试。
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={handleReload}
          className="h-10 rounded-lg bg-primary px-6 text-sm text-white hover:bg-primaryDark"
        >
          刷新重试
        </button>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas"
        >
          返回首页
        </button>
      </div>
    </div>
  )
}
