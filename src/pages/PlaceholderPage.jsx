/**
 * 通用占位页面 PlaceholderPage
 * 用于尚未实现详细内容的路由，保持设计稿视觉风格一致。
 */
export default function PlaceholderPage({ title = '功能开发中', desc = '该模块正在建设中，敬请期待。' }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center px-8 py-20 text-center">
      <div className="rounded-lg12 border border-line bg-surface px-12 py-16">
        <div className="text-[20px] font-semibold text-ink">{title}</div>
        <div className="mt-3 text-[13px] text-sub">{desc}</div>
        <div className="mt-6 inline-block rounded-lg bg-upload px-5 py-2 text-[12px] text-primaryDark">
          原型页面 · 点击交互保留
        </div>
      </div>
    </div>
  )
}
