import { useEffect, useMemo, useState } from 'react'
import { statsApi, reviewApi } from '../../api'
import EChart, { CHART_COLORS } from '../../components/common/EChart'
import { LoadingState } from '../../components/common/States'

/**
 * D31 学习统计看板（ECharts 可视化版，对接后端 API）
 *
 * 图表清单：
 * - 错题总量 / 掌握率 / 练习量 / 正确率 四个指标卡
 * - 学科分布（环形饼图）← GET /api/stats/entries/by-subject
 * - 掌握度三态分布（柱状图）← 由 overview 估算
 * - 近 30 天录入趋势（折线图）← GET /api/stats/entries/trend
 * - 四档难度正确率（柱状图）← GET /api/stats/practice/by-difficulty
 * - 近 90 天活动热力日历 ← GET /api/stats/activity
 */
export default function Stats() {
  const [overview, setOverview] = useState(null)
  const [trend, setTrend] = useState([])
  const [subjectDist, setSubjectDist] = useState([])
  const [difficulty, setDifficulty] = useState([])
  const [activity, setActivity] = useState([])
  const [todayReview, setTodayReview] = useState(null)

  useEffect(() => {
    Promise.all([
      statsApi.overview(),
      statsApi.entriesTrend(30),
      statsApi.bySubject(),
      statsApi.practiceByDifficulty(),
      statsApi.activity(),
      reviewApi.today(),
    ]).then(([ov, tr, sd, df, ac, rv]) => {
      setOverview(ov)
      setTrend(tr.items || [])
      setSubjectDist(sd.items || [])
      setDifficulty(df.items || [])
      setActivity(ac.items || [])
      setTodayReview(rv)
    }).catch(() => {})
  }, [])

  const loading = !overview

  // 掌握度三态分布（由总览 + 今日复习估算）
  const masteryDist = useMemo(() => {
    if (!overview) return []
    const total = overview.totalEntries || 0
    const mastered = total ? Math.round(total * (overview.masteryRate || 0) / 10) / 10 : 0
    const reviewing = todayReview?.todayCount || 0
    const nw = Math.max(0, total - Math.round(mastered) - reviewing)
    return [
      { name: '新题', value: nw },
      { name: '复习中', value: reviewing },
      { name: '已掌握', value: Math.round(mastered) },
    ]
  }, [overview, todayReview])

  // 学科分布 · 环形饼图
  const subjectOption = useMemo(() => {
    if (!subjectDist.length) return null
    return {
      color: CHART_COLORS,
      tooltip: { trigger: 'item', formatter: '{b}：{c} 题（{d}%）' },
      legend: { bottom: 0, textStyle: { color: '#64748B', fontSize: 12 } },
      series: [
        {
          name: '学科分布',
          type: 'pie',
          radius: ['45%', '70%'],
          center: ['50%', '45%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 },
          label: { show: false },
          data: subjectDist.map((i) => ({ name: i.subject, value: i.count })),
        },
      ],
    }
  }, [subjectDist])

  // 掌握度三态 · 柱状图
  const masteryOption = useMemo(() => {
    if (!masteryDist.length) return null
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: '{b}：{c} 题' },
      grid: { left: 40, right: 20, top: 20, bottom: 30 },
      xAxis: {
        type: 'category',
        data: masteryDist.map((i) => i.name),
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisLabel: { color: '#64748B', fontSize: 12 },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { color: '#94A3B8', fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barWidth: '42%',
          itemStyle: { borderRadius: [6, 6, 0, 0], color: '#2563EB' },
          label: { show: true, position: 'top', color: '#1E293B', fontSize: 12 },
          data: masteryDist.map((i, idx) => ({
            value: i.value,
            itemStyle: { color: ['#93C5FD', '#60A5FA', '#2563EB'][idx] },
          })),
        },
      ],
    }
  }, [masteryDist])

  // 日趋势 · 折线
  const trendOption = useMemo(() => {
    if (!trend.length) return null
    return {
      color: ['#2563EB'],
      tooltip: { trigger: 'axis' },
      grid: { left: 36, right: 20, top: 20, bottom: 30 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: trend.map((i) => i.date?.slice(5)),
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisLabel: { color: '#64748B', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { color: '#94A3B8', fontSize: 11 },
      },
      series: [
        {
          name: '新录入',
          type: 'line',
          smooth: true,
          symbolSize: 7,
          areaStyle: { opacity: 0.08 },
          data: trend.map((i) => i.count),
        },
      ],
    }
  }, [trend])

  // 四档难度正确率 · 柱状图
  const difficultyOption = useMemo(() => {
    if (!difficulty.length) return null
    const labels = { EASY: '简单', MEDIUM: '中等', HARD: '困难', CHALLENGE: '挑战' }
    return {
      color: ['#2563EB'],
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (p) => `${p[0].name}：正确率 ${p[0].value}%` },
      grid: { left: 60, right: 20, top: 20, bottom: 30 },
      xAxis: {
        type: 'category',
        data: difficulty.map((i) => labels[i.difficulty] || i.difficulty),
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisLabel: { color: '#64748B', fontSize: 12 },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        max: 100,
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { color: '#94A3B8', fontSize: 11, formatter: '{value}%' },
      },
      series: [
        {
          type: 'bar',
          barWidth: '42%',
          itemStyle: { borderRadius: [6, 6, 0, 0], color: (p) => (p.value < 60 ? '#EF4444' : '#2563EB') },
          label: { show: true, position: 'top', color: '#1E293B', fontSize: 12, formatter: '{c}%' },
          data: difficulty.map((i) => i.accuracy),
        },
      ],
    }
  }, [difficulty])

  // 活动热力日历
  const calendarOption = useMemo(() => {
    if (!activity.length) return null
    const data = activity.map((i) => [i.date, i.count])
    const dates = data.map((d) => d[0]).sort()
    const rangeStart = dates[0]
    const rangeEnd = dates[dates.length - 1]
    return {
      tooltip: { formatter: (p) => `${p.value[0]}<br/>活动数：${p.value[1]} 次` },
      visualMap: {
        min: 0, max: 8, orient: 'horizontal', left: 'center', bottom: 0,
        itemWidth: 12, itemHeight: 120,
        textStyle: { color: '#64748B', fontSize: 11 },
        inRange: { color: ['#EFF6FF', '#BFDBFE', '#60A5FA', '#2563EB'] },
      },
      calendar: {
        top: 40, left: 40, right: 30, bottom: 60,
        range: [rangeStart, rangeEnd],
        cellSize: ['auto', 16],
        itemStyle: { borderWidth: 3, borderColor: '#FFFFFF', color: '#F8FAFC' },
        splitLine: { show: false },
        yearLabel: { show: false },
        monthLabel: { color: '#64748B', fontSize: 11 },
        dayLabel: { color: '#94A3B8', fontSize: 10, firstDay: 1, nameMap: 'ZH' },
      },
      series: [
        {
          type: 'scatter',
          coordinateSystem: 'calendar',
          symbolSize: (val) => 4 + val[1] * 1.6,
          itemStyle: { color: '#2563EB' },
          data,
        },
      ],
    }
  }, [activity])

  if (loading) {
    return (
      <div className="px-4 py-6 md:px-8 md:py-7">
        <LoadingState type="card" rows={4} />
      </div>
    )
  }

  const masteredCount = overview.totalEntries ? Math.round(overview.totalEntries * (overview.masteryRate || 0) / 100) : 0

  const cards = [
    { label: '错题总量', value: overview.totalEntries, sub: `本周新增 ${overview.weeklyNew} 题` },
    { label: '已掌握率', value: `${overview.masteryRate}%`, sub: `已掌握 ${masteredCount} 题` },
    { label: '累计练习', value: overview.practiceTotal, sub: `正确率 ${overview.accuracy}%` },
    { label: '自定义标签', value: overview.tagCount, sub: '知识点标签数' },
  ]

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">学习统计</h1>
          <p className="mt-3 text-[12px] text-sub">看清错题分布，也看见持续进步。</p>
        </div>
      </div>

      {/* 指标卡 */}
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border border-line bg-surface p-5">
            <div className="text-[12px] text-sub">{c.label}</div>
            <div className="mt-2 text-[22px] font-semibold text-ink">{c.value}</div>
            <div className="mt-1 text-[11px] leading-relaxed text-sub">{c.sub}</div>
          </div>
        ))}
      </div>

      {/* 图表区 */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard title="学科分布">
          <EChart option={subjectOption} className="h-72 w-full" />
        </ChartCard>

        <ChartCard title="掌握度分布">
          <EChart option={masteryOption} className="h-72 w-full" />
        </ChartCard>

        <ChartCard title="近 30 天录入趋势" className="lg:col-span-2">
          <EChart option={trendOption} className="h-72 w-full" />
        </ChartCard>

        <ChartCard title="四档难度正确率">
          <EChart option={difficultyOption} className="h-72 w-full" />
        </ChartCard>

        <ChartCard title="近 90 天活动热力" className="lg:col-span-2">
          <EChart option={calendarOption} className="h-80 w-full" />
        </ChartCard>
      </div>
    </div>
  )
}

/** 图表卡片外壳 */
function ChartCard({ title, className = '', children }) {
  return (
    <section className={`rounded-lg border border-line bg-surface p-6 ${className}`}>
      <div className="text-[15px] font-semibold text-ink">{title}</div>
      <div className="mt-4">{children}</div>
    </section>
  )
}
