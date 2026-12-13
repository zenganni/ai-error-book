/**
 * 学生端全部页面 Mock 数据
 * 对应设计稿 D01 ~ D33
 */

// D01 学习工作台
export const workbenchStats = [
  { label: '累计错题', value: '128', note: '本周新增 12 题', highlight: false },
  { label: '今日待复习', value: '8', note: '完成后更新复习计划', highlight: true },
  { label: '已掌握率', value: '62.5%', note: '已掌握 80 / 128 题', highlight: false },
  { label: '累计练习', value: '96', note: '正确率 75.0%', highlight: false },
]
export const notebookOptions = ['数学 · 高一函数', '英语 · 阅读精练', '物理 · 力与运动']
export const uploadMethods = [
  { label: '屏幕截图', href: '/student/upload' },
  { label: '整卷上传', href: '/student/whole-paper' },
  { label: '多图批量录入', href: '/student/batch-upload' },
]
export const todayReview = {
  count: 8,
  groups: [{ subject: '函数与方程', count: 5 }, { subject: '英语定语从句', count: 3 }],
  progress: 33.3,
}
export const recentQuestions = [
  { id: 1, subject: '数学', status: '复习中', title: '已知函数 f(x) = x² − 4x + 3，求交点与最小值。', meta: '函数与方程 · 高一上 · A 卷' },
]

// D04 我的错题本
export const notebooks = [
  { id: 1, name: '数学 · 高一函数', desc: '函数、方程、图象', count: 64, date: '2026.09.23' },
  { id: 2, name: '英语 · 阅读精练', desc: '阅读理解、语法', count: 32, date: '2026.09.23' },
  { id: 3, name: '物理 · 力与运动', desc: '受力分析、运动学', count: 28, date: '2026.09.23' },
  { id: 4, name: '期中复习整理', desc: '跨学科复习归档', count: 4, date: '2026.09.23' },
]

// D06 本内错题列表
export const questionList = [
  { id: 1, subject: '数学', status: '复习中', title: '已知函数 f(x) = x² − 4x + 3，求交点与最小值。', meta: '函数与方程 · 高一上 · A 卷' },
  { id: 2, subject: '数学', status: '新题', title: '二次函数的对称轴与最值：如何使用配方法？', meta: '函数与方程 · 高一上 · B 卷' },
  { id: 3, subject: '数学', status: '已掌握', title: '函数的单调区间与图象性质。', meta: '函数性质 · 高一上 · A 卷' },
]
export const questionListMeta = { total: 64, statusBreakdown: '新题 12 / 复习中 28 / 已掌握 24' }

// D07 组合筛选
export const filterQuestions = [
  { id: 1, subject: '数学', status: '复习中', title: '求二次函数在给定区间上的最小值。', meta: '函数与方程 · 高一上 · A 卷' },
  { id: 2, subject: '数学', status: '复习中', title: '利用函数图象求不等式的解集。', meta: '函数与方程 · 高一上 · A 卷' },
]

// D08-D12 录入流程
export const uploadSteps = ['上传图片', '裁剪与调整', 'AI 分析', '校对并保存']
export const sampleQuestion = {
  subject: '高一数学 · 函数与方程',
  title: '例 3  已知函数 f(x) = x² − 4x + 3。',
  parts: ['(1) 求函数图象与 x 轴的交点；', '(2) 求函数在区间 [0, 3] 上的最小值。'],
  solution: '解：x² − 4x + 3 = 0\n(x − 1)(x − 3) = 0\n所以 x = 1 或 x = 3。',
}

// D13 批量录入
export const batchImages = [
  { id: 1, name: 'IMG_1021.jpg', status: '已校对' },
  { id: 2, name: 'IMG_1022.jpg', status: '已校对' },
  { id: 3, name: 'IMG_1023.jpg', status: '已校对' },
  { id: 4, name: 'IMG_1024.jpg', status: '待校对' },
  { id: 5, name: 'IMG_1025.jpg', status: '分析超时' },
]

// D14 整卷上传
export const paperPages = [
  { id: 1, label: '试卷第 1 页', size: 'JPG · 2.1 MB' },
  { id: 2, label: '试卷第 2 页', size: 'JPG · 2.1 MB' },
  { id: 3, label: '试卷第 3 页', size: 'JPG · 2.1 MB' },
]
export const recentPaperSessions = [
  { title: '数学周测 09.29', pages: 3, questions: 12, remaining: 4 },
]

// D20 错题详情
export const questionDetail = {
  title: '二次函数的交点与最小值',
  notebook: '数学 · 高一函数',
  date: '2026.10.06 收录',
  question: '已知函数 f(x) = x² − 4x + 3。\n(1) 求图象与 x 轴的交点；\n(2) 求函数在区间 [0, 3] 上的最小值。',
  answer: '交点：(1, 0)、(3, 0)；区间最小值：−1。',
  analysis: '配方得 f(x) = (x−2)²−1。令 f(x)=0，解得 x=1 或 3。顶点 x=2 在 [0,3] 内，因此最小值在 x=2 处取得。',
  note: '先检查顶点是否在给定区间内，再比较端点值。',
  tags: ['二次函数', '最值'],
  info: {
    mastery: '复习中', source: '拍照录入', reason: '答错', errorType: '概念不清',
    grade: '高一上 / A 卷', nextReview: '2026.10.07',
  },
}

// D21 编辑错题
export const editQuestion = {
  stem: '已知函数 f(x) = x² − 4x + 3。\n(1) 求图象与 x 轴的交点；\n(2) 求函数在区间 [0, 3] 上的最小值。',
  answer: '交点：(1, 0)、(3, 0)；区间最小值：−1。',
  analysis: '配方得 f(x) = (x−2)²−1。令 f(x)=0，解得 x=1 或 3。',
  note: '先检查顶点是否在给定区间内。',
  tags: ['二次函数', '最值'],
  grade: '高一上',
  level: 'A 卷',
  errorType: '概念不清',
  status: '答错',
}

// D23 知识点标签
export const knowledgeTree = {
  subjects: ['数学', '英语', '语文', '物理', '化学', '生物', '历史', '地理', '政治'],
  math: [
    { name: '函数', children: ['二次函数', '图象与性质', '区间最值', '函数单调性', '奇偶性'] },
  ],
}

// D24 举一反三
export const similarSetup = {
  source: '已知 f(x)=x²−4x+3，求交点与区间最小值。',
  difficulties: [
    { level: '简单', desc: '巩固概念' },
    { level: '适中', desc: '同类迁移' },
    { level: '困难', desc: '条件变化' },
    { level: '挑战', desc: '综合运用' },
  ],
  tags: ['二次函数', '最值'],
}

// D25 相似题作答
export const similarQuestion = {
  difficulty: '适中',
  tags: ['二次函数', '区间最值'],
  title: '已知函数 g(x) = x² − 6x + 5。\n(1) 求它与 x 轴的交点；\n(2) 求它在区间 [0, 4] 上的最小值。',
}

// D26 练习自判
export const practiceResult = {
  myAnswer: '零点为 x=1、x=5。\ng(x)=(x−3)²−4。\n3 位于区间 [0,4] 内，所以最小值为 −4。',
  reference: '交点：(1,0)、(5,0)。\n区间最小值：−4。\n先因式分解求交点；再配方，检查顶点 x=3 是否在给定区间内，最后确定最小值。',
}

// D27 练习历史
export const practiceHistory = {
  total: 96, accuracy: '75.0%', recent30: 42,
  records: [
    { topic: '二次函数 · 区间最值', difficulty: '适中', result: '正确', date: '10.06' },
    { topic: '函数图象与性质', difficulty: '困难', result: '错误', date: '10.05' },
    { topic: '定语从句辨析', difficulty: '简单', result: '正确', date: '10.04' },
    { topic: '受力分析', difficulty: '适中', result: '正确', date: '10.03' },
  ],
}

// D28 今日复习队列
export const reviewQueue = {
  todayCount: 8, todayDone: 4, progress: 33, total: 12,
  items: [
    { title: '二次函数的区间最小值', round: '第 2 轮 · 今日到期 · 上次答对' },
    { title: '函数图象的平移与对称', round: '第 1 轮 · 今日到期 · 上次答错' },
  ],
}

// D29 复习作答
export const reviewQuestion = {
  index: '1 / 8', subject: '数学 · 二次函数', round: '第 2 轮',
  question: '已知 f(x)=x²−4x+3，\n它在区间 [0,3] 上的最小值是多少？为什么？',
}

// D30 复习完成
export const reviewComplete = {
  total: 8, correct: 6, wrong: 2, mastered: 1,
}

// D31 学习统计
export const statsData = {
  total: 128, bySubject: '数学 64 / 英语 32 / 物理 28 / 其他 4',
  mastery: '62.5%', masteredCount: 80,
  practiceTotal: 96, byDifficulty: '简单 24 / 适中 48 / 困难 18 / 挑战 6',
  accuracy: '75.0%', correctCount: 72,
  weeklyTrend: [4, 7, 9, 12],
  subjectDist: [{ name: '数学', value: 64 }, { name: '英语', value: 32 }, { name: '物理', value: 28 }, { name: '其他', value: 4 }],
  difficultyAccuracy: [{ level: '简单', rate: '87.5%' }, { level: '适中', rate: '79.2%' }, { level: '困难', rate: '55.6%' }, { level: '挑战', rate: '50.0%' }],

  // —— 以下为 ECharts 可视化图表数据 ——
  // 近 6 个月录入 / 掌握趋势（折线图）
  monthlyTrend: {
    months: ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'],
    added: [14, 22, 19, 26, 24, 23],
    mastered: [6, 12, 15, 17, 14, 16],
  },
  // 掌握度三态分布（柱状图）
  masteryDist: [
    { name: '新题', value: 12 },
    { name: '复习中', value: 36 },
    { name: '已掌握', value: 80 },
  ],
  // 六类错误类型分布（饼图）
  errorTypeDist: [
    { name: '概念不清', value: 38 },
    { name: '审题失误', value: 26 },
    { name: '计算错误', value: 24 },
    { name: '方法不当', value: 22 },
    { name: '书写不规范', value: 10 },
    { name: '其他', value: 8 },
  ],
  // 知识点正确率排行（横向柱状图，升序，越靠下越薄弱）
  knowledgeAccuracy: [
    { name: '二次函数·区间最值', rate: 48 },
    { name: '函数图象平移', rate: 55 },
    { name: '受力分析', rate: 62 },
    { name: '定语从句', rate: 71 },
    { name: '导数单调性', rate: 78 },
    { name: '三角恒等变换', rate: 86 },
  ],
  // 连续练习天数
  practiceStreak: 12,
}

// 生成近 90 天的练习热力数据 [日期字符串, 当日练习题数]
// 规则固定（取日期天数做确定性伪随机），保证每次 mock 返回一致
function buildPracticeCalendar() {
  const list = []
  const today = new Date(2026, 9, 11) // 与演示数据时间一致
  for (let i = 89; i >= 0; i -= 1) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const day = d.getDay()
    const seed = (d.getDate() * 7 + d.getMonth() * 13) % 10
    // 周末练习更多；约 30% 的日子没练习
    let count = 0
    if (seed > 2) count = (seed % 5) + (day === 0 || day === 6 ? 3 : 1)
    list.push([key, count])
  }
  return list
}
export const practiceCalendar = buildPracticeCalendar()

// D32 打印预览
export const printData = {
  notebook: '数学 · 高一函数',
  studentName: '林同学',
  filterCount: 10,
  pages: 4,
  questions: [
    {
      id: 1,
      no: 1,
      source: 'A 卷 · 2026-09',
      stem: '已知函数 f(x) = x² − 4x + 3。\n(1) 求函数图象与 x 轴的交点坐标；\n(2) 求函数在区间 [0, 3] 上的最小值。',
      myAnswer: '',
      answer: '(1) 交点为 (1, 0) 和 (3, 0)；\n(2) 配方得 f(x) = (x−2)² − 1，对称轴 x = 2 在区间内，最小值为 −1。',
      analysis: '本题考查二次函数的零点与区间最值。配方后由对称轴与区间的位置关系判断最值点：对称轴在区间内时，顶点取最小值。',
      tags: ['二次函数', '区间最值'],
      hasImage: true,
    },
    {
      id: 2,
      no: 2,
      source: 'B 卷 · 2026-09',
      stem: '根据函数图象，写出函数 y = −x² + 2x + 3 的单调区间，并说明理由。',
      myAnswer: '在 (−∞, 1] 上单调递增，在 [1, +∞) 上单调递减。',
      answer: '增区间 (−∞, 1]，减区间 [1, +∞)。',
      analysis: '二次项系数为负，抛物线开口向下，对称轴 x = 1，对称轴左侧递增、右侧递减。',
      tags: ['函数性质', '单调区间'],
      hasImage: false,
    },
    {
      id: 3,
      no: 3,
      source: '作业 · 2026-10',
      stem: '求函数 f(x) = x² − 2ax + 1 在区间 [0, 2] 上的最小值（含参数 a，分类讨论）。',
      myAnswer: '',
      answer: '当 a < 0 时最小值为 1；当 0 ≤ a ≤ 2 时最小值为 1 − a²；当 a > 2 时最小值为 5 − 4a。',
      analysis: '对称轴 x = a 与区间 [0, 2] 的位置关系分三种情况讨论，是区间最值的典型变式。',
      tags: ['二次函数', '分类讨论'],
      hasImage: true,
    },
    {
      id: 4,
      no: 4,
      source: 'A 卷 · 2026-10',
      stem: '将函数 y = x² 的图象经过怎样的平移可以得到 y = (x−1)² + 2 的图象？',
      myAnswer: '向右平移 1 个单位，再向上平移 2 个单位。',
      answer: '向右平移 1 个单位长度，再向上平移 2 个单位长度。',
      analysis: '平移规律：左加右减（作用在 x 上），上加下减（作用在常数项上）。',
      tags: ['函数图象平移'],
      hasImage: false,
    },
  ],
}

// D33 数据导入导出
export const dataBackup = {
  exportInfo: '错题本、错题、标签、练习、复习及图片引用',
  formats: ['JSON', 'PDF', 'MD'],
  conflictModes: ['全部新建', '合并去重', '覆盖'],
  recentExport: '学习备份_20261006.json',
  exportStatus: '已完成',
  backupVersion: '4 本 / 128 题 / 18 个自定义标签',
}

// D34 个人资料
export const profile = {
  name: '林同学', email: 'student@example.com', stage: '高中', enrollYear: '2026',
  language: '简体中文', aiStatus: '可用（由管理员配置）', appVersion: 'v2.0',
}
