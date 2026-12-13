// 年级学期推断服务：基于用户 enrollYear（入学年份）+ 当前日期推算年级学期。
// 每年9月入学，每学年2学期：上学期9月-次年1月，下学期2月-6月。7-8月暑假归上学期。
const GRADE_TERMS = [
  '七年级上','七年级下','八年级上','八年级下',
  '九年级上','九年级下','高一上','高一下',
  '高二上','高二下','高三上','高三下'
]

function inferGradeTerm(enrollYear) {
  if (!enrollYear) return null
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  // 上学期：9,10,11,12,1 月；下学期：2,3,4,5,6 月；暑假 7,8 月归上学期末
  const isUpper = month >= 9 || month <= 1 || month >= 7
  const semesterOffset = isUpper ? 0 : 1
  const gradeIndex = (year - enrollYear) * 2 + semesterOffset
  if (gradeIndex < 0 || gradeIndex >= GRADE_TERMS.length) return null
  return GRADE_TERMS[gradeIndex]
}

module.exports = { GRADE_TERMS, inferGradeTerm }
