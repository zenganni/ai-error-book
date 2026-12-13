/**
 * 教师端模拟数据
 * 对应设计稿 D39 班级与成员管理、D40 教师布置作业
 */

// 班级信息
export const classInfo = {
  name: '高一（3）班 · 数学',
  code: 'DEMO26',
  studentCount: 42,
  teacher: '陈老师',
}

// 班级 Tab
export const classTabs = [
  { key: 'members', label: '班级成员', href: '#D39' },
  { key: 'assignment', label: '作业管理', href: '#D40' },
  { key: 'submission', label: '提交情况', href: '#D41' },
]

// 班级成员列表
export const classMembers = [
  { id: 1, name: '林同学', joinDate: '2026.09.01' },
  { id: 2, name: '王同学', joinDate: '2026.09.01' },
  { id: 3, name: '张同学', joinDate: '2026.09.03' },
  { id: 4, name: '李同学', joinDate: '2026.09.05' },
  { id: 5, name: '赵同学', joinDate: '2026.09.06' },
]

// 教师端统计
export const teacherStats = [
  { label: '班级数', value: '3', note: '本学期任课班级', highlight: false },
  { label: '学生总数', value: '126', note: '活跃 120 人', highlight: true },
  { label: '待批作业', value: '5', note: '2 份即将截止', highlight: false },
  { label: '平均掌握率', value: '68%', note: '较上周 +3%', highlight: false },
]

// 作业列表
export const assignments = [
  { id: 1, title: '函数与方程专项练习', className: '高一（3）班', deadline: '2026.10.12', submitted: 38, total: 42, status: '进行中' },
  { id: 2, title: '英语定语从句巩固', className: '高一（3）班', deadline: '2026.10.15', submitted: 30, total: 42, status: '进行中' },
  { id: 3, title: '物理受力分析周测', className: '高一（5）班', deadline: '2026.10.10', submitted: 40, total: 41, status: '即将截止' },
]

// D39B 创建班级 / 凭码加入
export const createClass = {
  classCode: 'DEMO26',
  joinHint: '将班级码发给学生，学生可在“我的班级”中加入。',
}

// D41 批改与提交情况
export const submissionStats = {
  total: 42, submitted: 38, unsubmitted: 4, graded: 20, avgScore: '87.5',
}
export const submissions = [
  { id: 1, name: '林同学', status: '已提交', score: 90, comment: '步骤清晰，继续保持。' },
  { id: 2, name: '王同学', status: '已提交', score: 85, comment: '注意区间端点的判断。' },
  { id: 3, name: '张同学', status: '待批改', score: null, comment: '' },
  { id: 4, name: '赵同学', status: '未提交', score: null, comment: '' },
]
