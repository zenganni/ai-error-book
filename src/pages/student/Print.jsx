import { useEffect, useMemo, useState } from 'react'
import studentApi from '../../api/student'
import { LoadingState } from '../../components/common/States'

/**
 * D32 打印预览与内容开关
 *
 * 能力：
 * - 内容开关：题干 / 我的答案 / 参考答案 / 解析 / 原图 / 标签
 * - A4 纵向排版，屏幕 1:1 预览（mm 单位），每题独立分页 / 紧凑排列两种版式
 * - 页眉（错题本名称、姓名）页脚（打印日期、页码 X/N），打印时由 @page 边距盒输出
 * - 原图缩放 30%–100% 滑块（默认 70%），多图自适应不溢出、自动分页
 * - 调用浏览器 window.print()，可直接另存为 PDF；打印时自动隐藏导航与控制面板
 */

// 打印内容开关定义
const CONTENT_OPTIONS = [
  { key: 'stem', label: '题干' },
  { key: 'myAnswer', label: '我的答案' },
  { key: 'answer', label: '参考答案' },
  { key: 'analysis', label: '解析' },
  { key: 'image', label: '原图' },
  { key: 'tags', label: '标签' },
]

function todayText() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function Print() {
  const [d, setD] = useState(null)

  // 内容开关默认值
  const [switches, setSwitches] = useState({
    stem: true,
    myAnswer: false,
    answer: true,
    analysis: false,
    image: false,
    tags: true,
  })
  const [layout, setLayout] = useState('single') // single=每题独立分页，compact=紧凑排列
  const [studentName, setStudentName] = useState('')
  const [scale, setScale] = useState(70) // 原图缩放百分比，默认 70%

  useEffect(() => {
    studentApi.getPrintData().then((r) => {
      setD(r.data)
      setStudentName(r.data.studentName || '')
    })
  }, [])

  // 动态生成 @page 边距盒样式（页眉姓名/错题本、页脚日期/页码），
  // 随姓名与内容设置实时更新
  const pageStyle = useMemo(() => {
    if (!d) return ''
    const safe = (s) => String(s).replace(/["\\]/g, '')
    return `
      @page {
        size: A4 portrait;
        margin: 16mm 15mm 18mm;
        @top-left { content: "${safe(d.notebook)}"; font-size: 9pt; color: #64748B; }
        @top-right { content: "姓名：${safe(studentName) || '________'}"; font-size: 9pt; color: #64748B; }
        @bottom-left { content: "打印日期：${todayText()}"; font-size: 9pt; color: #64748B; }
        @bottom-right { content: "第 " counter(page) " / " counter(pages) " 页"; font-size: 9pt; color: #64748B; }
      }
    `
  }, [d, studentName])

  if (!d) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <LoadingState type="detail" rows={1} />
      </div>
    )
  }

  const toggle = (key) => setSwitches((s) => ({ ...s, [key]: !s[key] }))
  const visibleQuestions = d.questions.filter((q) => {
    // 关闭原图时，没有文本内容可展示的题目也保留（题干默认开），这里不做过滤
    return true
  })

  const handlePrint = () => {
    window.print()
  }

  return (
    <div>
      {/* 动态 @page 页眉页脚样式（仅打印生效） */}
      <style>{pageStyle}</style>

      <div className="px-4 py-6 md:px-8 md:py-7">
        <h1 className="text-[27px] font-semibold leading-none text-ink no-print">打印预览</h1>
        <p className="mt-3 text-[12px] text-sub no-print">
          {d.notebook} · 当前筛选 {d.filterCount} 道，以下为 A4 纵向 1:1 预览。
        </p>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[300px_1fr]">
          {/* ============ 左侧控制面板（打印时隐藏） ============ */}
          <aside className="no-print h-fit rounded-lg12 border border-line bg-surface p-6 lg:sticky lg:top-6">
            <div className="text-[15px] font-semibold text-ink">打印内容</div>
            <div className="mt-4 grid grid-cols-2 gap-y-3">
              {CONTENT_OPTIONS.map((opt) => (
                <label key={opt.key} className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={switches[opt.key]}
                    onChange={() => toggle(opt.key)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>

            {/* 原图缩放滑块 */}
            <div className={`mt-6 ${switches.image ? '' : 'opacity-50'}`}>
              <div className="flex items-center justify-between text-[12px] text-sub">
                <span>原图缩放</span>
                <span className="font-semibold text-ink">{scale}%</span>
              </div>
              <input
                type="range"
                min={30}
                max={100}
                step={5}
                value={scale}
                disabled={!switches.image}
                onChange={(e) => setScale(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
              <div className="mt-1 flex justify-between text-[10px] text-sub">
                <span>30%</span>
                <span>默认 70%</span>
                <span>100%</span>
              </div>
            </div>

            <div className="mt-6">
              <label className="text-[12px] text-sub" htmlFor="print-name">
                页眉姓名
              </label>
              <input
                id="print-name"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="请输入姓名"
                className="mt-2 h-10 w-full rounded-md border border-line bg-canvas px-3 text-[13px] text-ink outline-none focus:border-primary"
              />
            </div>

            <div className="mt-5">
              <label className="text-[12px] text-sub" htmlFor="print-layout">
                排版方式
              </label>
              <select
                id="print-layout"
                value={layout}
                onChange={(e) => setLayout(e.target.value)}
                className="mt-2 h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none focus:border-primary"
              >
                <option value="single">每题独立分页</option>
                <option value="compact">紧凑排列（自动分页）</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="mt-6 h-10 w-full rounded-lg bg-primary text-[13px] text-white hover:bg-primaryDark"
            >
              开始打印 / 另存为 PDF
            </button>
            <p className="mt-3 text-center text-[11px] leading-relaxed text-sub">
              调用浏览器打印，可在打印对话框选择「另存为 PDF」
            </p>
          </aside>

          {/* ============ 右侧 A4 预览区 ============ */}
          <div className="min-w-0">
            <div className="print-sheets mx-auto w-fit space-y-5">
              {layout === 'single' ? (
                // 每题一张 A4
                visibleQuestions.map((q) => (
                  <PrintSheet key={q.id} header={{ notebook: d.notebook, studentName }} pageNo={q.no}>
                    <QuestionBlock q={q} switches={switches} scale={scale} />
                  </PrintSheet>
                ))
              ) : (
                // 紧凑排列：内容自然流动，超一页由打印自动分页
                <PrintSheet
                  key="compact"
                  header={{ notebook: d.notebook, studentName }}
                  pageNo={1}
                  compact
                >
                  <div className="space-y-7">
                    {visibleQuestions.map((q) => (
                      <QuestionBlock key={q.id} q={q} switches={switches} scale={scale} />
                    ))}
                  </div>
                </PrintSheet>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * A4 纸张（屏幕预览按 mm 渲染，与打印尺寸一致）
 * 屏幕显示页眉页脚；打印时这两块隐藏，改由 @page 边距盒输出
 */
function PrintSheet({ children, header, pageNo, compact = false }) {
  return (
    <div
      className={`a4-page relative mx-auto bg-white text-ink shadow-[0_4px_18px_rgba(30,41,59,0.10)] ${
        compact ? '' : 'a4-page--single'
      }`}
    >
      {/* 屏幕预览页眉（打印隐藏） */}
      <div className="a4-header flex items-start justify-between border-b border-line pb-2 text-[10pt] text-sub">
        <span>{header.notebook}</span>
        <span>姓名：{header.studentName || '________'}</span>
      </div>

      {/* 纸张内容 */}
      <div className="py-4">{children}</div>

      {/* 屏幕预览页脚（打印隐藏） */}
      <div className="a4-footer absolute inset-x-[15mm] bottom-[8mm] flex items-center justify-between border-t border-line pt-2 text-[9pt] text-sub">
        <span>打印日期：{todayText()}</span>
        <span>第 {pageNo} 页</span>
      </div>
    </div>
  )
}

/**
 * 单道错题的打印块
 * 根据内容开关渲染各区块；原图按 scale 缩放，宽度不超过纸张
 */
function QuestionBlock({ q, switches, scale }) {
  return (
    <article className="print-question break-inside-avoid">
      {/* 题号 + 来源 */}
      <div className="flex items-baseline justify-between">
        <h3 className="text-[12pt] font-semibold">{q.no}.</h3>
        <span className="text-[9pt] text-sub">{q.source}</span>
      </div>

      {/* 题干 */}
      {switches.stem && (
        <p className="mt-2 whitespace-pre-line text-[11pt] leading-7">{q.stem}</p>
      )}

      {/* 原图（mock 阶段用占位块演示缩放，真实环境替换为 <img>） */}
      {switches.image && q.hasImage && (
        <div className="mt-3">
          <div
            className="print-q-image flex max-w-full items-center justify-center rounded border border-dashed border-line bg-canvas text-[9pt] text-sub"
            style={{ width: `${scale}%`, aspectRatio: '4 / 3' }}
          >
            原题图片 · 缩放 {scale}%
          </div>
        </div>
      )}

      {/* 我的答案：未作答给出书写横线 */}
      {switches.myAnswer && (
        <div className="mt-4">
          <div className="text-[10pt] font-medium text-sub">我的答案</div>
          {q.myAnswer ? (
            <p className="mt-1 whitespace-pre-line text-[11pt] leading-7">{q.myAnswer}</p>
          ) : (
            <div className="mt-2 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="border-b border-line" />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 参考答案 */}
      {switches.answer && (
        <div className="mt-4">
          <div className="text-[10pt] font-medium text-sub">参考答案</div>
          <p className="mt-1 whitespace-pre-line text-[11pt] leading-7">{q.answer}</p>
        </div>
      )}

      {/* 解析 */}
      {switches.analysis && (
        <div className="mt-4 rounded-md bg-canvas p-3">
          <div className="text-[10pt] font-medium text-sub">解析</div>
          <p className="mt-1 text-[10.5pt] leading-7 text-sub">{q.analysis}</p>
        </div>
      )}

      {/* 标签 */}
      {switches.tags && q.tags?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {q.tags.map((t) => (
            <span key={t} className="rounded bg-upload px-2 py-0.5 text-[9pt] text-primaryDark">
              {t}
            </span>
          ))}
        </div>
      )}
    </article>
  )
}
