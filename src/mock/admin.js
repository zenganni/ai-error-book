/**
 * 管理员端模拟数据
 * 对应设计稿 D35 管理员 AI 配置、D36 用户管理、D46 学校组织管理台
 */

// 管理员设置 Tab
export const adminTabs = [
  { key: 'ai', label: 'AI 服务', href: '#D35' },
  { key: 'users', label: '用户管理', href: '#D36' },
  { key: 'maintain', label: '维护与日志', href: '#D37' },
  { key: 'integration', label: '外部集成', href: '#D38' },
]

// AI 服务配置
export const aiConfig = {
  provider: 'Gemini',
  providerOptions: ['Gemini', 'OpenAI 兼容', 'Azure OpenAI'],
  endpoint: 'https://ai.example.com/v1',
  apiKey: '••••••••••••••••',
  model: '由模型列表选择',
  timeout: 180,
}

// 用户列表
export const userList = [
  { id: 1, name: '林同学', role: '学生', class: '高一（3）班', status: '正常', lastActive: '2026-10-09' },
  { id: 2, name: '陈老师', role: '教师', class: '高一（3）班', status: '正常', lastActive: '2026-10-09' },
  { id: 3, name: '王同学', role: '学生', class: '高一（3）班', status: '正常', lastActive: '2026-10-08' },
  { id: 4, name: '刘老师', role: '教师', class: '高一（5）班', status: '正常', lastActive: '2026-10-09' },
  { id: 5, name: '张同学', role: '学生', class: '高一（3）班', status: '停用', lastActive: '2026-09-20' },
]

// 管理员概览统计
export const adminStats = [
  { label: '总用户数', value: '1,286', note: '学生 1,200 / 教师 86', highlight: false },
  { label: '今日活跃', value: '842', note: '较昨日 +12%', highlight: true },
  { label: '错题总数', value: '38,920', note: '本周新增 1,204', highlight: false },
  { label: 'AI 调用次数', value: '15,670', note: '今日 2,310 次', highlight: false },
]

// 学校组织
export const orgTree = [
  {
    name: '示例中学',
    children: [
      { name: '高一年级', count: 6 },
      { name: '高二年级', count: 6 },
      { name: '高三年级', count: 6 },
    ],
  },
]

// D37 维护与日志
export const maintainCards = [
  { title: '数据备份', desc: '最近备份 2026.10.09 02:00', action: '立即备份' },
  { title: '系统重置', desc: '清空业务数据，保留管理员账号', action: '重置' },
  { title: '缓存清理', desc: '清理 AI 结果缓存以释放空间', action: '清理缓存' },
]
export const systemLogs = [
  { time: '2026-10-09 14:23', level: 'INFO', msg: '学生 林同学 录入新错题' },
  { time: '2026-10-09 13:10', level: 'WARN', msg: 'AI 服务调用超时，已自动重试' },
  { time: '2026-10-09 10:05', level: 'INFO', msg: '管理员 登录系统' },
  { time: '2026-10-09 02:00', level: 'INFO', msg: '定时备份任务完成' },
]

// D38 外部集成
export const integrations = [
  { name: '飞书 / Lark', desc: '支持班级通知、作业提醒', status: '未连接' },
  { name: '钉钉', desc: '组织架构与消息通知', status: '未连接' },
  { name: '企业微信', desc: '同步通讯录与作业', status: '已连接' },
  { name: '学校 SSO', desc: '统一身份认证', status: '未连接' },
]
export const webhookLogs = [
  { time: '2026-10-09 14:23', event: '作业发布', target: '企业微信群', status: '成功' },
  { time: '2026-10-09 13:10', event: '成绩公布', target: '企业微信群', status: '成功' },
]

// D46 学校组织管理台
export const orgStats = {
  schools: 1, grades: 3, classes: 18, students: 1200, teachers: 86,
}
export const orgClasses = [
  { name: '高一（1）班', grade: '高一年级', students: 40, teacher: '李老师' },
  { name: '高一（2）班', grade: '高一年级', students: 41, teacher: '王老师' },
  { name: '高一（3）班', grade: '高一年级', students: 42, teacher: '陈老师' },
  { name: '高二（1）班', grade: '高二年级', students: 39, teacher: '刘老师' },
]
