import { Navigate } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import RequireAuth, { RedirectIfAuthed } from '../components/common/RequireAuth'
import { NotFound, NotFoundPage, ServerError } from '../components/common/States'

// 认证页
import Login from '../pages/auth/Login'
import Register from '../pages/auth/Register'
import ChangePassword from '../pages/auth/ChangePassword'

// 通用页（按角色复用 profile）
import Profile from '../pages/student/Profile'
import About from '../pages/common/About'
import ErrorStates from '../pages/common/ErrorStates'
import ConfirmDialogs from '../pages/common/ConfirmDialogs'
import FormulaSamples from '../pages/common/FormulaSamples'
import Parent from '../pages/common/Parent'

// 家长只读视图（清单 104/105/106）
import ParentLearningStats from '../pages/parent/LearningStats'
import ParentReviewProgress from '../pages/parent/ReviewProgress'
import ParentHomeworkView from '../pages/parent/HomeworkView'

// 学生端页面
import StudentWorkbench from '../pages/student/Workbench'
import NotebookList from '../pages/student/NotebookList'
import NewNotebook from '../pages/student/NewNotebook'
import QuestionList from '../pages/student/QuestionList'
import QuestionFilter from '../pages/student/QuestionFilter'
import Upload from '../pages/student/Upload'
import Crop from '../pages/student/Crop'
import Analyzing from '../pages/student/Analyzing'
import Proofread from '../pages/student/Proofread'
import UploadDone from '../pages/student/UploadDone'
import BatchUpload from '../pages/student/BatchUpload'
import WholePaper from '../pages/student/WholePaper'
import PaperSplit from '../pages/student/PaperSplit'
import PaperProofread from '../pages/student/PaperProofread'
import OCR from '../pages/student/OCR'
import QuestionDetail from '../pages/student/QuestionDetail'
import EditQuestion from '../pages/student/EditQuestion'
import KnowledgeTags from '../pages/student/KnowledgeTags'
import SimilarSetup from '../pages/student/SimilarSetup'
import SimilarAnswer from '../pages/student/SimilarAnswer'
import PracticeResult from '../pages/student/PracticeResult'
import PracticeHistory from '../pages/student/PracticeHistory'
import ReviewQueue from '../pages/student/ReviewQueue'
import ReviewAnswer from '../pages/student/ReviewAnswer'
import ReviewComplete from '../pages/student/ReviewComplete'
import Stats from '../pages/student/Stats'
import Print from '../pages/student/Print'
import Backup from '../pages/student/Backup'
import BindCode from '../pages/student/BindCode'
import StudentAssignmentList from '../pages/student/StudentAssignmentList'
import StudentSubmit from '../pages/student/StudentSubmit'
import AssignmentResult from '../pages/student/AssignmentResult'

// 教师端页面
import TeacherOverview from '../pages/teacher/Overview'
import TeacherClassManage from '../pages/teacher/ClassManage'
import TeacherAssignment from '../pages/teacher/Assignment'
import CreateClass from '../pages/teacher/CreateClass'
import Submission from '../pages/teacher/Submission'

// 管理员端页面
import AdminDashboard from '../pages/admin/Dashboard'
import AdminAIConfig from '../pages/admin/AIConfig'
import AdminUserManage from '../pages/admin/UserManage'
import Maintain from '../pages/admin/Maintain'
import Integration from '../pages/admin/Integration'
import OrgManage from '../pages/admin/OrgManage'

// 移动端页面
import MHome from '../pages/mobile/MHome'
import MUpload from '../pages/mobile/MUpload'
import MCrop from '../pages/mobile/MCrop'
import MProofread from '../pages/mobile/MProofread'
import MQuestionList from '../pages/mobile/MQuestionList'
import MQuestionDetail from '../pages/mobile/MQuestionDetail'
import MSimilar from '../pages/mobile/MSimilar'
import MSimilarResult from '../pages/mobile/MSimilarResult'
import MReview from '../pages/mobile/MReview'
import MReviewAnswer from '../pages/mobile/MReviewAnswer'
import MReviewComplete from '../pages/mobile/MReviewComplete'
import MAssignment from '../pages/mobile/MAssignment'
import MSubmit from '../pages/mobile/MSubmit'
import MMine from '../pages/mobile/MMine'

/**
 * 完整路由配置
 * - /login、/register：独立布局，已登录用户自动跳转角色首页
 * - 其余业务路由：RequireAuth 守卫，未登录跳转 /login
 */
const routes = [
  {
    path: '/login',
    element: <RedirectIfAuthed><Login /></RedirectIfAuthed>,
  },
  {
    path: '/register',
    element: <RedirectIfAuthed><Register /></RedirectIfAuthed>,
  },
  {
    path: '/change-password',
    element: <RequireAuth><ChangePassword /></RequireAuth>,
  },

  // 500 服务异常页（独立全屏）
  {
    path: '/500',
    element: <ServerError />,
  },

  {
    path: '/',
    element: <RequireAuth><AppLayout /></RequireAuth>,
    children: [
      { index: true, element: <Navigate to="/student" replace /> },

      // ===== 学生端 =====
      { path: 'student', element: <StudentWorkbench /> },
      { path: 'student/notebook', element: <NotebookList /> },
      { path: 'student/notebook/new', element: <NewNotebook /> },
      { path: 'student/notebook/:id', element: <QuestionList /> },
      { path: 'student/questions/filter', element: <QuestionFilter /> },
      { path: 'student/upload', element: <Upload /> },
      { path: 'student/upload/crop', element: <Crop /> },
      { path: 'student/upload/analyzing', element: <Analyzing /> },
      { path: 'student/upload/proofread', element: <Proofread /> },
      { path: 'student/upload/done', element: <UploadDone /> },
      { path: 'student/batch-upload', element: <BatchUpload /> },
      { path: 'student/whole-paper', element: <WholePaper /> },
      { path: 'student/paper/split', element: <PaperSplit /> },
      { path: 'student/paper/proofread', element: <PaperProofread /> },
      { path: 'student/ocr', element: <OCR /> },
      { path: 'student/question/:id', element: <QuestionDetail /> },
      { path: 'student/question/:id/edit', element: <EditQuestion /> },
      { path: 'student/tags', element: <KnowledgeTags /> },
      { path: 'student/similar', element: <SimilarSetup /> },
      { path: 'student/similar/answer', element: <SimilarAnswer /> },
      { path: 'student/similar/result', element: <PracticeResult /> },
      { path: 'student/practice/history', element: <PracticeHistory /> },
      { path: 'student/review', element: <ReviewQueue /> },
      { path: 'student/review/answer', element: <ReviewAnswer /> },
      { path: 'student/review/complete', element: <ReviewComplete /> },
      { path: 'student/stats', element: <Stats /> },
      { path: 'student/print', element: <Print /> },
      { path: 'student/backup', element: <Backup /> },
      { path: 'student/bindcode', element: <BindCode /> },
      { path: 'student/profile', element: <Profile /> },
      { path: 'student/class', element: <StudentAssignmentList /> },
      { path: 'student/assignment', element: <StudentAssignmentList /> },
      { path: 'student/assignment/:id/submit', element: <StudentSubmit /> },
      { path: 'student/assignment/:id/result', element: <AssignmentResult /> },

      // ===== 教师端 =====
      { path: 'teacher', element: <TeacherOverview /> },
      { path: 'teacher/class', element: <TeacherClassManage /> },
      { path: 'teacher/class/new', element: <CreateClass /> },
      { path: 'teacher/assignment', element: <TeacherAssignment /> },
      { path: 'teacher/submission', element: <Submission /> },
      { path: 'teacher/analytics', element: <TeacherOverview /> },
      { path: 'teacher/profile', element: <Profile /> },

      // ===== 管理员端 =====
      { path: 'admin', element: <AdminDashboard /> },
      { path: 'admin/ai', element: <AdminAIConfig /> },
      { path: 'admin/users', element: <AdminUserManage /> },
      { path: 'admin/maintain', element: <Maintain /> },
      { path: 'admin/integration', element: <Integration /> },
      { path: 'admin/org', element: <OrgManage /> },
      { path: 'admin/profile', element: <Profile /> },

      // ===== 通用页面 =====
      { path: 'common/about', element: <About /> },
      { path: 'common/error-states', element: <ErrorStates /> },
      { path: 'common/dialogs', element: <ConfirmDialogs /> },
      { path: 'common/formula', element: <FormulaSamples /> },
      { path: 'parent', element: <Parent /> },
      { path: 'parent/stats', element: <ParentLearningStats /> },
      { path: 'parent/review', element: <ParentReviewProgress /> },
      { path: 'parent/homework', element: <ParentHomeworkView /> },

      // ===== 移动端 =====
      { path: 'm/home', element: <MHome /> },
      { path: 'm/upload', element: <MUpload /> },
      { path: 'm/crop', element: <MCrop /> },
      { path: 'm/proofread', element: <MProofread /> },
      { path: 'm/questions', element: <MQuestionList /> },
      { path: 'm/question/:id', element: <MQuestionDetail /> },
      { path: 'm/question/:id/edit', element: <EditQuestion /> },
      { path: 'm/similar', element: <MSimilar /> },
      { path: 'm/similar/result', element: <MSimilarResult /> },
      { path: 'm/review', element: <MReview /> },
      { path: 'm/review/answer', element: <MReviewAnswer /> },
      { path: 'm/review/complete', element: <MReviewComplete /> },
      { path: 'm/assignment', element: <MAssignment /> },
      { path: 'm/assignment/:id/submit', element: <MSubmit /> },
      { path: 'm/assignment/:id/result', element: <AssignmentResult /> },
      { path: 'm/mine', element: <MMine /> },

      // 404：登录后访问未匹配的业务路径
      { path: '*', element: <NotFound /> },
    ],
  },

  // 顶层未匹配路径：全屏 404
  { path: '*', element: <NotFoundPage /> },
]

export default routes
