/**
 * 枚举口径双向映射（ENG-002 §8 V4）
 * 服务端存英文枚举，页面读的是中文展示串；转换只发生在门面层。
 * 每个值带 [zh, en] 两个标签：M9 切语言时由 setLang 决定取哪一列，页面代码不动。
 */

let LANG = 'zh'

/** 表值一律 [中文, 英文]；第三列（可选）是该值在页面上的语义色/排序提示键 */
const TABLES = {
  subject: {
    MATH: ['数学', 'Math'],
    ENGLISH: ['英语', 'English'],
    CHINESE: ['语文', 'Chinese'],
    PHYSICS: ['物理', 'Physics'],
    CHEMISTRY: ['化学', 'Chemistry'],
    BIOLOGY: ['生物', 'Biology'],
    HISTORY: ['历史', 'History'],
    GEOGRAPHY: ['地理', 'Geography'],
    POLITICS: ['政治', 'Politics'],
    GENERAL: ['综合', 'General'],
  },
  mastery: {
    NEW: ['新题', 'New'],
    REVIEWING: ['复习中', 'Reviewing'],
    MASTERED: ['已掌握', 'Mastered'],
  },
  errorStatus: {
    WRONG: ['答错', 'Wrong'],
    UNANSWERED: ['未作答', 'Unanswered'],
    UNKNOWN: ['未标注', 'Unknown'],
  },
  source: {
    CAPTURE: ['拍照录入', 'Photo'],
    SCREENSHOT: ['截屏录入', 'Screenshot'],
    SHEET: ['整卷识别', 'Full sheet'],
    OCR: ['OCR 识别', 'OCR'],
    MANUAL: ['手动录入', 'Manual'],
    EXTERNAL: ['外部导入', 'Imported'],
  },
  difficulty: {
    EASY: ['简单', 'Easy'],
    MEDIUM: ['适中', 'Medium'],
    HARD: ['困难', 'Hard'],
    CHALLENGE: ['挑战', 'Challenge'],
  },
  /** 练习自评：正确 / 错误 */
  practiceResult: {
    CORRECT: ['正确', 'Correct'],
    WRONG: ['错误', 'Wrong'],
  },
  /** 复习自评：掌握 / 模糊（与练习同枚举，展示词不同） */
  reviewResult: {
    CORRECT: ['掌握', 'Mastered'],
    WRONG: ['模糊', 'Unclear'],
  },
  /** 提交的服务端状态（批改视角） */
  submissionStatus: {
    SUBMITTED: ['待批改', 'To mark'],
    LATE: ['迟交待批', 'Late to mark'],
    GRADED: ['已批改', 'Graded'],
  },
  /** 学生视角派生状态 */
  viewStatus: {
    PENDING: ['待提交', 'To submit'],
    SUBMITTED: ['已提交', 'Submitted'],
    GRADED: ['已批改', 'Graded'],
    LATE: ['迟交', 'Late'],
    MISSING: ['未交', 'Missing'],
  },
  assignmentStatus: {
    DRAFT: ['草稿', 'Draft'],
    PUBLISHED: ['进行中', 'Active'],
    CLOSED: ['已截止', 'Closed'],
  },
  bindingStatus: {
    PENDING: ['待确认', 'Pending'],
    CONFIRMED: ['已确认', 'Confirmed'],
    REJECTED: ['已拒绝', 'Rejected'],
    REVOKED: ['已解绑', 'Unbound'],
  },
  stage: {
    PRIMARY: ['小学', 'Primary'],
    JUNIOR: ['初中', 'Junior'],
    SENIOR: ['高中', 'Senior'],
    COLLEGE: ['大学', 'College'],
  },
  sheetStatus: {
    UPLOADED: ['已上传', 'Uploaded'],
    ANALYZING: ['识别中', 'Recognizing'],
    SELECTING: ['选题中', 'Selecting'],
    VERIFYING: ['核对中', 'Verifying'],
    DONE: ['已完成', 'Completed'],
    FAILED: ['失败', 'Failed'],
  },
  sheetQuestionStatus: {
    PENDING: ['待识别', 'Pending'],
    OK: ['已识别', 'Recognized'],
    FAILED: ['识别失败', 'Failed'],
  },
  backupType: {
    BACKUP_JSON: ['手动', 'Manual'],
    BACKUP_MD: ['手动', 'Manual'],
    SYSTEM_BACKUP: ['系统', 'System'],
  },
  taskStatus: {
    PENDING: ['排队中', 'Queued'],
    RUNNING: ['进行中', 'Running'],
    DONE: ['完成', 'Done'],
    FAILED: ['失败', 'Failed'],
  },
  /** 账号状态：服务端是 isActive 布尔，本地是中文串 */
  userStatus: {
    true: ['正常', 'Active'],
    false: ['停用', 'Disabled'],
  },
  /** 角色：页面用英文小写做路由与权限判断，不做本地化。
   *  USER 是账号全局角色（UserRole），STUDENT 是班级成员角色（ClassMember.role，E86） */
  role: {
    ADMIN: ['admin', 'admin'],
    USER: ['student', 'student'],
    STUDENT: ['student', 'student'],
    TEACHER: ['teacher', 'teacher'],
    PARENT: ['parent', 'parent'],
  },
  logLevel: {
    DEBUG: ['DEBUG', 'DEBUG'],
    INFO: ['INFO', 'INFO'],
    WARN: ['WARN', 'WARN'],
    ERROR: ['ERROR', 'ERROR'],
  },
  aiFeature: {
    GENERAL: ['通用', 'General'],
    SHEET: ['整卷', 'Sheet'],
    OCR: ['OCR', 'OCR'],
    PRACTICE: ['练习', 'Practice'],
  },
}

export const ENUM_KINDS = Object.keys(TABLES)

export function setLang(lang) {
  LANG = lang === 'en' ? 'en' : 'zh'
}

export function getLang() {
  return LANG
}

/** 服务端枚举 → 页面展示串（未知值原样返回，便于发现契约漂移） */
export function label(kind, value) {
  const row = TABLES[kind] && TABLES[kind][value]
  if (!row) return value
  return LANG === 'en' ? row[1] : row[0]
}

/** 页面展示串（或枚举原值）→ 服务端枚举；写请求前归一化用 */
export function code(kind, value) {
  const table = TABLES[kind]
  if (!table) return value
  if (value === undefined || value === null) return value
  if (Object.prototype.hasOwnProperty.call(table, value)) return value
  const want = String(value).trim()
  const hit = Object.keys(table).find((k) => table[k][0] === want || table[k][1] === want)
  return hit || want
}

/** 某枚举的全部展示串（页面的下拉选项、筛选 chips 由门面提供，避免页面硬编码） */
export function labels(kind) {
  const table = TABLES[kind] || {}
  const uniq = []
  Object.keys(table).forEach((k) => {
    const v = LANG === 'en' ? table[k][1] : table[k][0]
    if (!uniq.includes(v)) uniq.push(v)
  })
  return uniq
}

/** 审计日志 action → 本地日志的「模块」列 */
const ACTION_MODULE = {
  USER_LOGIN: '认证',
  USER_LOGOUT: '认证',
  USER_REGISTER: '认证',
  USER_UPDATE: '用户',
  USER_STATUS_CHANGE: '用户',
  USER_DELETE: '用户',
  ADMIN_USER_DELETE: '用户',
  NB_CREATE: '错题本',
  NB_UPDATE: '错题本',
  NB_DELETE: '错题本',
  ENTRY_CREATE: '错题',
  ENTRY_UPDATE: '错题',
  ENTRY_DELETE: '错题',
  TAG_CREATE: '知识点',
  TAG_UPDATE: '知识点',
  TAG_DELETE: '知识点',
  ADMIN_TAG_MERGE: '知识点',
  PRACTICE_GENERATE: '练习',
  PRACTICE_ANSWER: '练习',
  PRACTICE_JUDGE: '练习',
  PRACTICE_CLEAR: '练习',
  REVIEW_SUBMIT: '复习',
  AI_ANALYZE: 'AI',
  AI_REGENERATE: 'AI',
  AI_CONFIG_UPDATE: 'AI 配置',
  ADMIN_AI_CONFIG_UPDATE: 'AI 配置',
  AI_CONFIG_TEST: 'AI 配置',
  PROMPT_UPDATE: 'AI 配置',
  SHEET_CREATE: '整卷',
  SHEET_PAGE_ADD: '整卷',
  SHEET_PAGE_DELETE: '整卷',
  SHEET_ANALYZE: '整卷',
  SHEET_CONFIRM: '整卷',
  OCR_ANALYZE: 'OCR',
  EXPORT_CREATE: '导入导出',
  IMPORT_PRECHECK: '导入导出',
  IMPORT_CONFIRM: '导入导出',
  ADMIN_CACHE_CLEAR: '缓存',
  ADMIN_LOG_CLEAN: '日志',
  ADMIN_BACKUP_DELETE: '备份',
  ADMIN_CREDENTIAL_CREATE: '外部集成',
  ADMIN_CREDENTIAL_REVOKE: '外部集成',
  SYSTEM_CONFIG_UPDATE: '系统',
  SYSTEM_RESET: '系统',
  CLASS_CREATE: '班级',
  CLASS_UPDATE: '班级',
  CLASS_DELETE: '班级',
  CLASS_JOIN: '班级',
  CLASS_MEMBER_REMOVE: '班级',
  CLASS_CODE_REGENERATE: '班级',
  ASSIGNMENT_CREATE: '作业',
  ASSIGNMENT_UPDATE: '作业',
  ASSIGNMENT_DELETE: '作业',
  ASSIGNMENT_PUBLISH: '作业',
  ASSIGNMENT_TO_ENTRY: '作业',
  SUBMISSION_CREATE: '作业',
  SUBMISSION_GRADE: '批改',
  PARENT_BIND_REQUEST: '家长',
  PARENT_BIND_CONFIRM: '家长',
  PARENT_BIND_REJECT: '家长',
  PARENT_BIND_REVOKE: '家长',
}

export function moduleOfAction(action) {
  return ACTION_MODULE[action] || '系统'
}

export default { LANG, setLang, getLang, label, code, labels, moduleOfAction }
