import { Navigate, useLocation } from 'react-router-dom'
import { useRole, ROLE_HOME } from '../../context/RoleContext'

/**
 * 路由守卫 RequireAuth
 * - 未登录 → 重定向到 /login（携带 redirect 参数）
 * - 首登强制改密（mustChangePassword）→ 重定向到 /change-password
 * - 已登录 → 渲染子路由
 * 说明：会话在 RoleProvider 首帧同步恢复（无异步 sessionLoading），
 * 因此守卫可立即判定登录态，深链接刷新不会出现先跳登录再弹回的竞态。
 */
export default function RequireAuth({ children }) {
  const { isAuthenticated, user } = useRole()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }
  if (user?.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />
  }
  return children
}

/**
 * 登录页守卫：已登录用户访问 /login 时，跳转到对应角色首页
 */
export function RedirectIfAuthed({ children }) {
  const { isAuthenticated, role } = useRole()
  if (isAuthenticated) {
    return <Navigate to={ROLE_HOME[role]} replace />
  }
  return children
}
