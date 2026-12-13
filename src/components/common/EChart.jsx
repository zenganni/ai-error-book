import { useEffect, useRef } from 'react'

// 按需引入 ECharts 模块，避免全量打包
import * as echarts from 'echarts/core'
import { BarChart, LineChart, PieChart, ScatterChart } from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CalendarComponent,
  VisualMapComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CalendarComponent,
  VisualMapComponent,
  CanvasRenderer,
])

/**
 * 通用图表组件 EChart
 *
 * 用法：
 *   <EChart option={chartOption} className="h-64" />
 *
 * 能力：
 * - 自动初始化 / 更新 option / 销毁实例
 * - ResizeObserver 监听容器尺寸，响应式自动重绘
 * - 统一使用项目配色（蓝白主题）
 */

// 项目主题调色板（主蓝 + 辅色，对应 tailwind 语义色）
export const CHART_COLORS = [
  '#2563EB', // primary
  '#60A5FA',
  '#93C5FD',
  '#1D4ED8', // primaryDark
  '#16A34A', // success
  '#F59E0B',
  '#EF4444',
  '#8CA0AE',
]

export default function EChart({ option, className = 'h-64 w-full' }) {
  const ref = useRef(null)
  const chartRef = useRef(null)

  useEffect(() => {
    if (!ref.current) return undefined

    // 初始化实例
    const chart = echarts.init(ref.current)
    chartRef.current = chart

    // 容器尺寸变化时自动重绘（侧边栏折叠、窗口缩放、移动端旋转）
    const resizeObserver = new ResizeObserver(() => chart.resize())
    resizeObserver.observe(ref.current)

    return () => {
      resizeObserver.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  // option 变化时合并更新
  useEffect(() => {
    if (chartRef.current && option) {
      chartRef.current.setOption(option, true)
    }
  }, [option])

  return <div ref={ref} className={className} />
}
