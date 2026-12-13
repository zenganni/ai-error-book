import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  EmptyState,
  ErrorState,
  NetworkError,
  LoadingState,
  PageState,
  ErrorBoundary,
} from '../../components/common/States'

/**
 * D47 空数据 / 加载 / 错误状态（可交互演示页）
 * 供测试与设计验收使用：
 * - PageState 三态容器（加载 / 空数据 / 报错重试）
 * - 四种骨架屏预设
 * - ErrorBoundary 渲染崩溃恢复
 * - 404 / 500 页面跳转
 */

// 演示用：会主动崩溃的子组件
function Bomb({ shouldThrow }) {
  if (shouldThrow) throw new Error('演示错误：子组件渲染时抛出了一个异常')
  return (
    <div className="rounded-lg12 border border-line bg-surface p-6 text-sm text-ink">
      这个区域由 ErrorBoundary 保护，当前渲染正常 ✅
    </div>
  )
}

// 演示卡片外壳
function DemoCard({ title, desc, children }) {
  return (
    <section className="rounded-lg12 border border-line bg-surface p-6">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      {desc && <p className="mt-1 text-[12px] text-sub">{desc}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

// 次级小按钮
function MiniButton({ active, ...props }) {
  return (
    <button
      type="button"
      className={`h-9 rounded-lg border px-4 text-[13px] ${
        active
          ? 'border-primary bg-primary text-white'
          : 'border-line bg-surface text-ink hover:bg-canvas'
      }`}
      {...props}
    />
  )
}

export default function ErrorStates() {
  /* —— PageState 三态演示状态 —— */
  const [phase, setPhase] = useState('success') // success | empty | loading | error | network
  const [reloadTick, setReloadTick] = useState(0)

  // 模拟一次带失败概率的"请求"，由按钮直接控制更直观
  const fakeData = [
    { id: 1, title: '数学 · 函数错题' },
    { id: 2, title: '物理 · 力学错题' },
  ]

  /* —— ErrorBoundary 演示状态 —— */
  const [explode, setExplode] = useState(false)

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">异常与恢复状态</h1>
      <p className="mt-3 max-w-2xl text-[12px] leading-relaxed text-sub">
        统一的页面加载骨架屏、空数据、网络/服务错误三态，以及 ErrorBoundary
        崩溃兜底。所有异常态都提供明确的重试或返回首页入口。
      </p>

      <div className="mt-6 space-y-5">
        {/* 1. PageState 三态容器 */}
        <DemoCard
          title="① PageState 三态容器"
          desc="页面数据请求统一写法：loading 显示骨架屏，error 显示重试，空数组显示空状态。"
        >
          <div className="mb-4 flex flex-wrap gap-2">
            <MiniButton active={phase === 'loading'} onClick={() => setPhase('loading')}>
              模拟加载中
            </MiniButton>
            <MiniButton active={phase === 'success'} onClick={() => setPhase('success')}>
              加载成功（有数据）
            </MiniButton>
            <MiniButton active={phase === 'empty'} onClick={() => setPhase('empty')}>
              加载成功（空数据）
            </MiniButton>
            <MiniButton active={phase === 'error'} onClick={() => setPhase('error')}>
              服务报错
            </MiniButton>
            <MiniButton active={phase === 'network'} onClick={() => setPhase('network')}>
              网络断开
            </MiniButton>
          </div>

          <PageState
            loading={phase === 'loading'}
            error={
              phase === 'error'
                ? { code: 500, message: '服务器内部错误（模拟），请稍后重试' }
                : phase === 'network'
                  ? new Error('Network Error：Failed to fetch')
                  : null
            }
            isEmpty={phase === 'empty'}
            onRetry={() => {
              setPhase('loading')
              setTimeout(() => {
                setReloadTick((n) => n + 1)
                setPhase('success')
              }, 800)
            }}
            skeletonType="list"
            skeletonRows={3}
            empty={{
              icon: '📭',
              title: '暂无数据',
              desc: '当前条件下没有查询到内容，试试调整筛选条件。',
              action: '清除筛选',
              onAction: () => setPhase('success'),
            }}
          >
            <ul className="divide-y divide-line rounded-lg border border-line">
              {fakeData.map((item) => (
                <li key={item.id} className="flex items-center justify-between p-4 text-[13px] text-ink">
                  {item.title}
                  <span className="text-[12px] text-sub">编号 {item.id}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-sub">已重试恢复次数：{reloadTick}</p>
          </PageState>
        </DemoCard>

        {/* 2. 骨架屏四种预设 */}
        <DemoCard title="② 骨架屏 LoadingState（四种预设）" desc="卡片网格 / 表格行 / 列表行 / 详情块。">
          <div className="space-y-6">
            <div>
              <p className="mb-2 text-[12px] font-medium text-sub">card（默认，卡片网格）</p>
              <LoadingState type="card" rows={3} />
            </div>
            <div>
              <p className="mb-2 text-[12px] font-medium text-sub">table（表格行）</p>
              <LoadingState type="table" rows={3} />
            </div>
            <div>
              <p className="mb-2 text-[12px] font-medium text-sub">list（列表行）</p>
              <LoadingState type="list" rows={3} />
            </div>
            <div>
              <p className="mb-2 text-[12px] font-medium text-sub">detail（详情块）</p>
              <LoadingState type="detail" rows={1} />
            </div>
          </div>
        </DemoCard>

        {/* 3. 空 / 错误 / 网络错误静态态 */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <DemoCard title="③ 空数据 EmptyState">
            <EmptyState
              icon="📒"
              title="还没有错题本"
              desc="新建第一本错题本，开始整理你的错题。"
              action="新建错题本"
              onAction={() => {}}
            />
          </DemoCard>
          <DemoCard title="④ 服务错误 ErrorState">
            <ErrorState
              icon="⚠️"
              title="加载失败"
              desc="服务器内部错误（模拟）"
              code={500}
              action="重新加载"
              onAction={() => {}}
            />
          </DemoCard>
          <DemoCard title="⑤ 网络错误 NetworkError">
            <NetworkError onRetry={() => {}} />
          </DemoCard>
        </div>

        {/* 4. ErrorBoundary 崩溃恢复 */}
        <DemoCard
          title="⑥ ErrorBoundary 崩溃边界"
          desc="点击按钮让子组件抛错，边界自动兜底；点降级页的「重试」恢复。"
        >
          <div className="mb-4">
            <MiniButton active={explode} onClick={() => setExplode(true)}>
              触发子组件崩溃
            </MiniButton>
          </div>
          <ErrorBoundary
            key={String(explode)}
            fallback={({ error, reset }) => (
              <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
                <p className="text-[14px] font-semibold text-red-600">局部模块崩溃（自定义降级 UI）</p>
                <p className="mt-1 text-[12px] text-sub">{error.message}</p>
                <button
                  type="button"
                  onClick={() => { reset(); setExplode(false) }}
                  className="mt-4 h-9 rounded-lg bg-primary px-4 text-[13px] text-white hover:bg-primaryDark"
                >
                  重试恢复
                </button>
              </div>
            )}
          >
            <Bomb shouldThrow={explode} />
          </ErrorBoundary>
        </DemoCard>

        {/* 5. 404 / 500 跳转 */}
        <DemoCard title="⑦ 404 / 500 异常页" desc="全屏异常页，均提供返回首页 / 刷新重试入口。">
          <div className="flex flex-wrap gap-3">
            <Link
              to="/this-page-does-not-exist"
              className="flex h-10 items-center rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas"
            >
              查看 404 页面
            </Link>
            <Link
              to="/500"
              className="flex h-10 items-center rounded-lg border border-line bg-surface px-5 text-[13px] text-ink hover:bg-canvas"
            >
              查看 500 页面
            </Link>
          </div>
        </DemoCard>
      </div>
    </div>
  )
}
