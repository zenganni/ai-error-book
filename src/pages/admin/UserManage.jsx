import { useEffect, useState } from 'react'
import adminApi from '../../api/admin'
import { useRole } from '../../context/RoleContext'
import { useToast } from '../../components/common/Toast'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { EmptyState, LoadingState } from '../../components/common/States'

/**
 * 管理员端 · 用户管理（E72–E74）
 * - GET /api/admin/users?q&status&role&page 用户检索
 * - PATCH /api/admin/users/:id/status 启用/停用（超管/自己受保护）
 * - DELETE /api/admin/users/:id 删除（超管/自己受保护）
 * - 后端无创建用户端点：账号由自助注册/种子脚本产生
 */

const ROLE_CN = { ADMIN: '管理员', TEACHER: '教师', PARENT: '家长', USER: '学生', STUDENT: '学生' }

const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('zh-CN', { hour12: false })
}

export default function UserManage() {
  const { user: currentUser } = useRole()
  const toast = useToast()
  const [users, setUsers] = useState([])
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [confirmToggle, setConfirmToggle] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const loadUsers = (q = '') => {
    setLoading(true)
    adminApi.getUsers(q ? { q } : {})
      .then((r) => setUsers(r.items || []))
      .catch((e) => toast.error(e.message || '用户列表加载失败'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadUsers() }, [])

  // 服务端检索：回车或点击搜索触发（避免逐键抖动）
  const handleSearch = () => loadUsers(keyword.trim())

  const refresh = () => loadUsers(keyword.trim())

  // DEV-021-01：停用/启用改为经确认弹窗触发（用例集预期「弹出确认且可取消」）
  const handleToggleStatus = async () => {
    if (!confirmToggle) return
    const u = confirmToggle
    const next = !u.isActive
    setBusyId(u.id)
    try {
      await adminApi.setUserStatus(u.id, next)
      toast.success(`已${next ? '启用' : '停用'} ${u.name}`)
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, isActive: next } : x)))
      setConfirmToggle(null)
    } catch (e) {
      toast.error(e.message || '操作失败')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    setBusyId(confirmDelete.id)
    try {
      await adminApi.deleteUser(confirmDelete.id)
      toast.success(`已删除 ${confirmDelete.name}`)
      setConfirmDelete(null)
      refresh()
    } catch (e) {
      toast.error(e.message || '删除失败')
    } finally {
      setBusyId(null)
    }
  }

  const isProtected = (u) => u.role === 'ADMIN' || u.id === currentUser?.id

  return (
    <div className="px-4 py-6 md:px-8 md:py-7">
      <div>
        <h1 className="text-[27px] font-semibold leading-none text-ink">用户管理</h1>
        <p className="mt-3 text-xs text-sub">管理系统内所有学生、教师与家长账号；新账号通过自助注册产生。</p>
      </div>

      <div className="mt-4 flex gap-2">
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}
          className="h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm outline-none focus:border-primary md:w-[300px]"
          placeholder="搜索邮箱或姓名"
        />
        <button onClick={handleSearch} className="h-[42px] rounded-lg border border-line bg-surface px-4 text-sm text-ink hover:bg-canvas">搜索</button>
      </div>

      {loading ? (
        <div className="mt-4"><LoadingState type="table" rows={5} /></div>
      ) : users.length === 0 ? (
        <EmptyState icon="👥" title="没有匹配的用户" />
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-b border-line text-xs text-sub">
                <th className="px-6 py-4 font-normal">姓名</th>
                <th className="px-6 py-4 font-normal">邮箱</th>
                <th className="px-6 py-4 font-normal">角色</th>
                <th className="px-6 py-4 font-normal">状态</th>
                <th className="px-6 py-4 font-normal">最后活跃</th>
                <th className="px-6 py-4 font-normal">操作</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-line last:border-0">
                  <td className="px-6 py-4 text-sm text-ink">
                    {u.name}
                    {u.role === 'ADMIN' && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-700">超管</span>}
                    {u.id === currentUser?.id && <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-700">当前账号</span>}
                  </td>
                  <td className="px-6 py-4 text-xs text-sub">{u.email}</td>
                  <td className="px-6 py-4 text-xs text-sub">{ROLE_CN[u.role] || u.role}</td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex h-[26px] items-center rounded-md px-2.5 text-[11px] ${u.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {u.isActive ? '正常' : '停用'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-xs text-sub">{fmtDate(u.lastLoginAt)}</td>
                  <td className="px-6 py-4">
                    <div className="flex gap-2">
                      <button
                        onClick={() => !isProtected(u) && setConfirmToggle(u)}
                        disabled={isProtected(u) || busyId === u.id}
                        className={`text-sm hover:underline ${isProtected(u) ? 'text-gray-300 cursor-not-allowed' : 'text-primaryDark'} disabled:opacity-60`}
                      >
                        {u.isActive ? '停用' : '启用'}
                      </button>
                      <button
                        onClick={() => !isProtected(u) && setConfirmDelete(u)}
                        disabled={isProtected(u) || busyId === u.id}
                        className={`text-sm hover:underline ${isProtected(u) ? 'text-gray-300 cursor-not-allowed' : 'text-red-500'} disabled:opacity-60`}
                      >
                        删除
                      </button>
                    </div>
                    {isProtected(u) && <div className="mt-1 text-[10px] text-gray-400">受保护</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmToggle}
        title={confirmToggle?.isActive ? '停用账号？' : '启用账号？'}
        description={
          confirmToggle?.isActive
            ? `确定停用「${confirmToggle?.name}」（${confirmToggle?.email}）吗？停用后该账号将无法登录。`
            : `确定启用「${confirmToggle?.name}」（${confirmToggle?.email}）吗？启用后该账号可正常登录。`
        }
        confirmText={confirmToggle?.isActive ? '确认停用' : '确认启用'}
        danger={!!confirmToggle?.isActive}
        onConfirm={handleToggleStatus}
        onCancel={() => setConfirmToggle(null)}
      />

      <ConfirmDialog
        open={!!confirmDelete}
        title="删除用户？"
        description={`确定删除用户「${confirmDelete?.name}」（${confirmDelete?.email}）吗？此操作不可恢复。`}
        confirmText="确认删除"
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}
