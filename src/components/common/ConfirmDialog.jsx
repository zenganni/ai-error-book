import { useEffect, useState } from 'react'

/**
 * 通用确认弹窗 ConfirmDialog
 *
 * 适用场景：删除、清空、重置等高危操作的二次确认。
 *
 * 能力：
 * - 自定义标题 / 描述 / 按钮文案
 * - children 插槽：在描述下方渲染任意自定义内容
 * - danger：危险操作，确认按钮变红
 * - needConfirmWord + confirmWord：要求输入确认词（精确匹配）才可点击
 * - validate：自定义输入校验函数，返回 true 或错误提示字符串
 * - ESC 键关闭弹窗（异步处理中禁用，防止中途退出）
 * - 点击遮罩关闭（异步处理中禁用）
 * - 异步 onConfirm：处理期间按钮 loading 且全部关闭入口锁定；
 *   onConfirm 抛错时弹窗保持打开并展示错误信息
 */
export default function ConfirmDialog({
  open = false,
  title,
  description,
  children,
  confirmText = '确认',
  cancelText = '取消',
  loadingText = '处理中…',
  danger = false,
  needConfirmWord = false,
  confirmWord = 'RESET',
  inputLabel,
  inputPlaceholder,
  validate,
  closeOnEsc = true,
  closeOnOverlay = true,
  onConfirm,
  onCancel,
}) {
  const [word, setWord] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // 弹窗每次打开时重置内部状态
  useEffect(() => {
    if (open) {
      setWord('')
      setLoading(false)
      setErrorMsg('')
    }
  }, [open])

  // ESC 关闭 + 打开时锁定背景滚动
  useEffect(() => {
    if (!open) return undefined

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && closeOnEsc && !loading) {
        onCancel?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)

    // 锁定背景滚动，关闭后还原
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [open, closeOnEsc, loading, onCancel])

  if (!open) return null

  // 输入校验：优先使用自定义 validate，其次确认词精确匹配
  const getInputError = () => {
    if (validate) {
      const result = validate(word)
      if (result === true || result === undefined) return ''
      return typeof result === 'string' ? result : '输入内容不符合要求'
    }
    if (needConfirmWord && word !== confirmWord) {
      return `请输入「${confirmWord}」`
    }
    return ''
  }

  const inputError = getInputError()
  const canConfirm = !inputError

  const handleConfirm = async () => {
    if (!canConfirm || loading) return
    setLoading(true)
    setErrorMsg('')
    try {
      await onConfirm?.()
      // 成功后清空输入，关闭由父组件控制 open
      setWord('')
    } catch (err) {
      // 异步失败：保持弹窗打开，展示错误，允许重试
      setErrorMsg(err?.message || '操作失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  const handleCancel = () => {
    if (loading) return // 处理中不允许关闭
    setWord('')
    setErrorMsg('')
    onCancel?.()
  }

  const showInput = needConfirmWord || !!validate

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
      onClick={() => closeOnOverlay && handleCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题行：危险操作显示红色警示图标 */}
        <div className="flex items-start gap-3">
          {danger && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-lg">
              ⚠️
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            {description && (
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-sub">
                {description}
              </p>
            )}
          </div>
        </div>

        {/* 自定义内容插槽 */}
        {children && <div className="mt-4">{children}</div>}

        {/* 输入校验区 */}
        {showInput && (
          <div className="mt-5">
            <label className="text-xs text-sub">
              {inputLabel || (needConfirmWord ? `请输入「${confirmWord}」确认操作` : '请输入内容')}
            </label>
            <input
              value={word}
              onChange={(e) => {
                setWord(e.target.value)
                setErrorMsg('')
              }}
              disabled={loading}
              className={`mt-2 h-10 w-full rounded-md border bg-canvas px-3 text-sm text-ink outline-none transition-colors disabled:opacity-60 ${
                inputError ? 'border-red-400 focus:border-red-500' : 'border-line focus:border-primary'
              }`}
              placeholder={inputPlaceholder || (needConfirmWord ? `输入 ${confirmWord}` : '')}
            />
            {inputError && <p className="mt-1.5 text-xs text-red-500">{inputError}</p>}
          </div>
        )}

        {/* 异步错误提示 */}
        {errorMsg && (
          <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-xs text-red-600">{errorMsg}</div>
        )}

        {/* 操作按钮区 */}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleCancel}
            disabled={loading}
            className="h-10 rounded-lg border border-line bg-surface px-5 text-sm text-ink hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canConfirm || loading}
            className={`h-10 min-w-[88px] rounded-lg px-5 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50 ${
              danger
                ? 'bg-red-500 hover:bg-red-600'
                : 'bg-primary hover:bg-primaryDark disabled:hover:bg-primary'
            }`}
          >
            {loading ? (
              <span className="flex items-center justify-center gap-1.5">
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                {loadingText}
              </span>
            ) : (
              confirmText
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
