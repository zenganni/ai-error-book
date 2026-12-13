import { useState } from 'react'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { useToast } from '../../components/common/Toast'

/**
 * D48 危险操作与未保存确认弹窗（可交互演示页）
 * 演示 ConfirmDialog 全部能力：
 * 1. 普通确认 + 自定义内容插槽
 * 2. 危险操作（红色按钮 + 警示图标）
 * 3. 确认词校验（输入 RESET 才可点击）
 * 4. 自定义输入校验（validate 函数）
 * 5. 异步操作 loading（期间 ESC / 遮罩 / 取消全部锁定）
 * 6. 异步失败保持弹窗并展示错误
 */

// 触发按钮
function Trigger({ tone = 'default', ...props }) {
  const cls =
    tone === 'danger'
      ? 'border-red-300 bg-red-50 text-red-600 hover:bg-red-100'
      : 'border-line bg-surface text-ink hover:bg-canvas'
  return (
    <button
      type="button"
      className={`h-10 rounded-lg border px-4 text-[13px] ${cls}`}
      {...props}
    />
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

export default function ConfirmDialogs() {
  const toast = useToast()

  // 当前打开的弹窗类型：null | normal | danger | word | custom | async | asyncFail
  const [active, setActive] = useState(null)

  const close = () => setActive(null)

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <h1 className="text-[27px] font-semibold leading-none text-ink">确认弹窗</h1>
      <p className="mt-3 max-w-2xl text-[12px] leading-relaxed text-sub">
        高危操作统一二次确认。支持红色危险按钮、确认词/自定义输入校验、ESC 关闭、
        遮罩点击关闭、异步 loading（处理中锁定所有关闭入口）。
      </p>

      <div className="mt-6 space-y-5">
        {/* 触发按钮组 */}
        <DemoCard title="弹窗类型" desc="点击按钮打开对应弹窗。">
          <div className="flex flex-wrap gap-3">
            <Trigger onClick={() => setActive('normal')}>普通确认（自定义内容）</Trigger>
            <Trigger tone="danger" onClick={() => setActive('danger')}>
              危险操作 · 删除错题本
            </Trigger>
            <Trigger onClick={() => setActive('word')}>确认词校验 · 清空数据</Trigger>
            <Trigger onClick={() => setActive('custom')}>自定义校验 · 重命名限制</Trigger>
            <Trigger onClick={() => setActive('async')}>异步操作 · 成功（loading）</Trigger>
            <Trigger tone="danger" onClick={() => setActive('asyncFail')}>
              异步操作 · 失败
            </Trigger>
          </div>
        </DemoCard>

        {/* 交互说明 */}
        <DemoCard title="键盘与交互规则" desc="测试时请逐项验证。">
          <ul className="list-inside list-disc space-y-1.5 text-[13px] text-sub">
            <li>弹窗打开后按 <b className="text-ink">ESC</b> 可关闭；异步处理中按 ESC 无效。</li>
            <li>点击弹窗外的<b className="text-ink">遮罩</b>可关闭；异步处理中点击无效。</li>
            <li>弹窗打开时<b className="text-ink">背景页面不可滚动</b>。</li>
            <li>校验不通过时确认按钮置灰；校验错误实时红字提示。</li>
            <li>异步处理中确认按钮显示转圈 loading，取消按钮置灰。</li>
            <li>异步失败时弹窗保持打开，底部红条展示错误，可修改后重试。</li>
          </ul>
        </DemoCard>
      </div>

      {/* ① 普通确认 + children 自定义内容 */}
      <ConfirmDialog
        open={active === 'normal'}
        title="退出本次编辑？"
        description="当前页面有未保存的修改。"
        confirmText="放弃修改"
        cancelText="继续编辑"
        onConfirm={() => { close(); toast.info('已放弃修改') }}
        onCancel={close}
      >
        {/* children 插槽：自定义内容 */}
        <div className="rounded-lg bg-canvas p-3 text-[12px] text-sub">
          未保存内容：题干修改 1 处、标签新增 2 个。退出后这些内容将丢失。
        </div>
      </ConfirmDialog>

      {/* ② 危险操作：红色按钮 */}
      <ConfirmDialog
        open={active === 'danger'}
        danger
        title="删除错题本「数学 · 高一函数」"
        description="错题本内 64 道错题将被一并删除，此操作不可恢复。"
        confirmText="确认删除"
        onConfirm={() => { close(); toast.success('错题本已删除') }}
        onCancel={close}
      />

      {/* ③ 确认词校验 */}
      <ConfirmDialog
        open={active === 'word'}
        danger
        title="清空全部错题数据"
        description="将删除所有错题本、错题与练习记录，不可恢复。"
        confirmText="清空数据"
        needConfirmWord
        confirmWord="RESET"
        onConfirm={() => { close(); toast.success('数据已清空') }}
        onCancel={close}
      />

      {/* ④ 自定义 validate 校验：至少输入 5 个字符 */}
      <ConfirmDialog
        open={active === 'custom'}
        title="归档错题本"
        description="请输入归档原因（至少 5 个字）。"
        confirmText="确认归档"
        inputLabel="归档原因"
        inputPlaceholder="例如：学期结束，归档备查"
        validate={(value) =>
          value.trim().length >= 5 ? true : '归档原因至少需要 5 个字'
        }
        onConfirm={() => { close(); toast.success('已归档') }}
        onCancel={close}
      />

      {/* ⑤ 异步成功：模拟 1.5s 请求 */}
      <ConfirmDialog
        open={active === 'async'}
        danger
        title="批量删除 12 道错题"
        description="删除后不可恢复，正在调用后端接口期间无法关闭弹窗。"
        confirmText="删除"
        loadingText="删除中…"
        onConfirm={async () => {
          await new Promise((resolve) => setTimeout(resolve, 1500))
          close()
          toast.success('12 道错题已删除')
        }}
        onCancel={close}
      />

      {/* ⑥ 异步失败：1.5s 后抛错，弹窗保持 */}
      <ConfirmDialog
        open={active === 'asyncFail'}
        danger
        title="解散班级「高一（3）班」"
        description="模拟后端返回失败：弹窗不会关闭，并提示错误原因。"
        confirmText="解散班级"
        loadingText="提交中…"
        onConfirm={async () => {
          await new Promise((resolve) => setTimeout(resolve, 1500))
          throw new Error('班级内仍有 42 名学生，请先移除全部成员后再解散。')
        }}
        onCancel={close}
      />
    </div>
  )
}
