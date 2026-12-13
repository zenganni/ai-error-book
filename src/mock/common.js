/**
 * 公共页面 Mock 数据
 * 对应设计稿 D47（异常状态）、D48（确认弹窗）、D49（公式与首登改密）
 */

// 内置 mock 账号（学生/教师/管理员），真实环境由后端校验
export const mockAccounts = {
  student: { password: '123456', name: '林同学', role: 'student' },
  teacher: { password: '123456', name: '陈老师', role: 'teacher' },
  admin: { password: '123456', name: '管理员', role: 'admin' },
}

// D47 异常与恢复状态
export const errorStates = [
  { key: 'empty', title: '没有错题', desc: '先创建一本错题本，或添加第一道题。', action: '去添加' },
  { key: 'loading', title: '正在加载', desc: '保留页面结构，避免等待时发生跳动。', action: '' },
  { key: 'ai-not-config', title: 'AI 尚未配置', desc: '联系管理员配置 AI 服务后再开始分析。', action: '返回工作台' },
  { key: 'network', title: '网络连接失败', desc: '图片已保留，请检查网络后重试。', action: '重新分析' },
  { key: 'auth', title: '服务鉴权失败', desc: '当前服务配置不可用，请联系管理员。', action: '返回上传' },
  { key: 'timeout', title: '分析超时', desc: '已保留图片，可取消或再次分析。', action: '重试分析' },
  { key: 'parse-fail', title: '结果解析失败', desc: '服务返回的内容不完整，请重新分析。', action: '重试分析' },
  { key: 'unsupported', title: '内容无法处理', desc: '请更换清晰、适合学习用途的题目图片。', action: '更换图片' },
  { key: 'unknown', title: '暂时无法完成', desc: '出现未知错误，原图与输入内容已保留。', action: '返回重试' },
  { key: 'register-closed', title: '注册已关闭', desc: '当前暂不接受新账号，已有用户可登录。', action: '返回登录' },
  { key: 'session', title: '会话失效 / 账号停用', desc: '重新登录；账号停用时请联系管理员。', action: '去登录' },
  { key: 'storage', title: '保存失败 / 空间不足', desc: '请勿关闭页面，联系管理员处理后重试。', action: '返回校对' },
]

// D48 确认弹窗
export const confirmDialogs = [
  {
    key: 'delete',
    title: '删除所选 2 道错题？',
    desc: '删除后无法恢复。将移除所选错题及相关复习记录；不会删除其他筛选结果。',
    confirm: '确认删除',
    cancel: '取消',
  },
  {
    key: 'notebook-delete',
    title: '这个错题本还不能删除',
    desc: '本内仍有 64 道错题。请先清空或转移题目，再删除错题本。',
    confirm: '查看本内题目',
    cancel: '返回列表',
  },
  {
    key: 'unsaved',
    title: '离开并放弃未保存内容？',
    desc: '你修改了题干、答案或标签。离开将丢失本次尚未保存的更改。',
    confirm: '放弃并离开',
    cancel: '继续编辑',
  },
  {
    key: 'reset',
    title: '系统重置确认',
    desc: '已生成备份。范围：清空业务数据、保留管理员。需输入确认词 RESET。',
    confirm: '确认重置',
    cancel: '取消',
    needConfirmWord: true,
  },
]

// D49 公式渲染样例
export const formulaSamples = [
  { label: '行内公式', tex: 'f(x) = x² − 4x + 3' },
  { label: '配方法', tex: 'f(x) = (x−2)² − 1' },
  { label: '分式', tex: 'x = (−b ± √(b²−4ac)) / 2a' },
  { label: '矩阵', tex: '2 × 2 方阵 / 上下标 / 中文混排' },
]

// D02 登录
export const loginData = {
  slogan: '把每一次错题，\n变成下一次进步。',
  features: 'AI 整理 · 人工校对 · 针对练习 · 科学复习',
  sampleTitle: '高一数学 · 函数与方程',
  sampleQuestion: '例 3  已知函数 f(x) = x² − 4x + 3。',
  defaultEmail: 'student@example.com',
}

// D03 注册
export const registerData = {
  title: '建立你的学习空间',
  desc: '补充学习资料后，录题时自动带出年级与学期',
  fields: ['邮箱 *', '密码 *', '确认密码 *', '姓名（选填）', '学段（选填）', '入学年（选填）'],
  hint: '预计年级：高一上学期 · 录题时可以更改',
}

// D45 家长端
export const parentData = {
  child: '林同学',
  classInfo: '高一（3）班 / 绑定状态：已确认',
  stats: [
    { label: '错题总量', value: '128' },
    { label: '已掌握率', value: '62.5%' },
    { label: '练习正确率', value: '75.0%' },
  ],
  recentHomework: { title: '函数与方程 · 巩固练习 03', score: '90 / 100', status: '已批改' },
}
