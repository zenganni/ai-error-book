import { useMemo } from 'react'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkRehype from 'remark-rehype'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import rehypeRaw from 'rehype-raw'
import rehypeStringify from 'rehype-stringify'
import DOMPurify from 'isomorphic-dompurify'

/**
 * Markdown+LaTeX 公式渲染组件
 * - 使用 unified 链处理 Markdown（remark）+ LaTeX（rehype-katex）
 * - 支持行内公式 $...$ 和块级公式 $$...$$
 * - 代码高亮（rehype-highlight）
 * - DOMPurify 做 XSS 过滤
 */
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: false })
  .use(rehypeRaw)
  .use(rehypeKatex)
  .use(rehypeHighlight)
  .use(rehypeStringify)

export default function FormulaRenderer({ content = '' }) {
  const html = useMemo(() => {
    if (!content) return ''
    try {
      const file = processor.processSync(String(content))
      return DOMPurify.sanitize(String(file), {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form'],
        FORBID_ATTR: ['onerror', 'onload'],
        // KaTeX 排版依赖元素内联 style（vertical-align/height/margin），
        // 故不禁 style 属性；事件类属性由 DOMPurify 默认全量剔除
      })
    } catch (e) {
      return DOMPurify.sanitize(String(content))
    }
  }, [content])
  return <div className="formula-content" dangerouslySetInnerHTML={{ __html: html }} />
}
