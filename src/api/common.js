import * as data from '../mock/common'
import { mockAccounts } from '../mock/common'

/**
 * 通用展示数据 API
 * 这些页面对应的是设计稿组件规范（异常态、弹窗、公式样例等），后端不存在业务实体，
 * 因此一律使用本地数据（保持 { data } 信封），不再发起虚假的 /api/common/* HTTP 请求，
 * 避免后端在线返回 404 时页面拿不到数据（BUG-005）。
 */
export const commonApi = {
  getErrorStates: () => Promise.resolve({ data: data.errorStates }),
  getDialogs: () => Promise.resolve({ data: data.confirmDialogs }),
  getFormulaSamples: () => Promise.resolve({ data: data.formulaSamples }),
  getLogin: () => Promise.resolve({ data: data.loginData }),
  getRegister: () => Promise.resolve({ data: data.registerData }),
  getParent: () => Promise.resolve({ data: data.parentData }),
  /**
   * 本地账号校验（仅离线演示降级用；线上登录由 RoleContext 调真实后端）
   * @param {{username:string, password:string}} payload
   */
  login: (payload) => {
    const acc = mockAccounts[payload.username]
    if (!acc || acc.password !== payload.password) {
      return Promise.resolve({ code: 401, data: null, message: '账号或密码错误' })
    }
    return Promise.resolve({
      code: 200,
      data: { username: payload.username, name: acc.name, role: acc.role },
      message: 'ok',
    })
  },
}

export default commonApi
