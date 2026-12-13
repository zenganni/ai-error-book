import request from './request.js'
import { teacherStats } from '../mock/teacher'

/**
 * 教师端 API（对接真实后端）
 * 班级：/api/classes
 * 作业：/api/assignments
 * 概览统计无独立教师端点，使用本地展示数据（不再发虚假 HTTP 请求）。
 */
export const teacherApi = {
  // ---- 班级 ----
  getClasses: () => request.get('/api/classes'),
  createClass: (name) => request.post('/api/classes', { name }),
  renameClass: (id, name) => request.patch(`/api/classes/${id}`, { name }),
  deleteClass: (id) => request.delete(`/api/classes/${id}`),
  regenerateCode: (id) => request.post(`/api/classes/${id}/code`),
  getMembers: (id) => request.get(`/api/classes/${id}/members`),
  removeMember: (classId, studentId) => request.delete(`/api/classes/${classId}/members/${studentId}`),

  // ---- 作业 ----
  getAssignments: (classId) => {
    const qs = classId ? `?classId=${encodeURIComponent(classId)}` : ''
    return request.get(`/api/assignments${qs}`)
  },
  createAssignment: (data) => request.post('/api/assignments', data),
  updateAssignment: (id, data) => request.patch(`/api/assignments/${id}`, data),
  deleteAssignment: (id) => request.delete(`/api/assignments/${id}`),
  getSubmissions: (assignmentId) => request.get(`/api/assignments/${assignmentId}/submissions`),
  getAssignmentStats: (assignmentId) => request.get(`/api/assignments/${assignmentId}/stats`),
  gradeSubmission: (assignmentId, studentId, data) => request.post(
    `/api/assignments/${assignmentId}/submissions/${studentId}/grade`,
    data,
  ),

  // ---- 概览（纯展示壳，本地数据）----
  getStats: () => Promise.resolve(teacherStats),
}

export default teacherApi
