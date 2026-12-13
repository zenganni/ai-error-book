import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import store from '../../store'

/**
 * D46 学校组织管理台
 * 学校/年级维度属 ENG-002 §6 冻结的 school 域（缺口 G-25），本期以班级为组织单元：
 * 统计卡由 E82 班级与 E84 用户账号真实汇总，班级列表支持搜索与年级文本筛选。
 */
export default function OrgManage() {
  const navigate = useNavigate()
  const [keyword, setKeyword] = useState('')
  const [grade, setGrade] = useState('全部年级')

  const classes = useMemo(() => store.getClasses(), [])
  const users = useMemo(() => store.getUsers(), [])

  const grades = useMemo(() => [...new Set(classes.map((c) => c.grade).filter(Boolean))], [classes])
  const stats = useMemo(() => ({
    grades: grades.length,
    classes: classes.length,
    students: users.filter((u) => u.role === 'student').length,
    teachers: users.filter((u) => u.role === 'teacher').length,
    parents: users.filter((u) => u.role === 'parent').length,
  }), [grades, classes, users])

  const rows = useMemo(() => classes.filter((c) => {
    if (keyword && !`${c.name}${c.code}${c.teacher}`.includes(keyword.trim())) return false
    if (grade !== '全部年级' && c.grade !== grade) return false
    return true
  }), [classes, keyword, grade])

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[27px] font-semibold leading-none text-ink">学校组织管理</h1>
          <p className="mt-3 text-[12px] text-sub">按班级维护师生归属；学校与年级层级待 school 域解冻后接入。</p>
        </div>
        <button onClick={() => navigate('/teacher/class/new')} className="h-10 rounded-lg bg-primary px-5 text-[13px] text-white hover:opacity-90">
          + 新建班级
        </button>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        {[
          { k: '年级', v: stats.grades },
          { k: '班级', v: stats.classes },
          { k: '学生', v: stats.students },
          { k: '教师', v: stats.teachers },
          { k: '家长', v: stats.parents },
        ].map((s) => (
          <div key={s.k} className="rounded-lg12 border border-line bg-surface p-5">
            <div className="text-[12px] text-sub">{s.k}</div>
            <div className="mt-2 text-[22px] font-semibold text-ink">{s.v}</div>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-lg12 border border-line bg-surface p-6">
        <div className="text-[15px] font-semibold text-ink">班级列表</div>
        <div className="mt-4 flex items-center gap-3">
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-[13px] outline-none md:w-[280px]"
            placeholder="搜索班级 / 邀请码 / 班主任"
          />
          <select
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            className="h-[42px] rounded-md border border-line bg-surface px-3 text-[13px] outline-none"
          >
            <option>全部年级</option>
            {grades.map((g) => <option key={g}>{g}</option>)}
          </select>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-[13px]">
            <thead className="text-[12px] text-sub">
              <tr>{['班级', '邀请码', '学生数', '班主任', '操作'].map((h) => <th key={h} className="border-b border-line px-4 py-3 font-normal">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-b border-line">
                  <td className="px-4 py-3 text-ink">
                    {c.name}
                    {c.grade && <span className="ml-2 text-[11px] text-sub">{c.grade}</span>}
                  </td>
                  <td className="px-4 py-3 text-sub">{c.code || '—'}</td>
                  <td className="px-4 py-3 text-ink">{c.studentCount}</td>
                  <td className="px-4 py-3 text-sub">{c.teacher || '—'}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => navigate('/teacher/class')} className="text-[12px] text-primaryDark">管理</button>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-[12px] text-sub">没有匹配的班级。</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
