#!/usr/bin/env node
/**
 * 密码重置脚本（运维用）
 * 用法: node scripts/reset-password.js <email> <newPassword>
 * 效果: 将指定用户密码重置为 newPassword，并清除 mustChangePassword 标记
 */
const bcrypt = require('bcryptjs')
const prisma = require('../src/prisma')

async function main() {
  const [email, newPassword] = process.argv.slice(2)
  if (!email || !newPassword) {
    console.error('用法: node scripts/reset-password.js <email> <newPassword>')
    process.exit(1)
  }
  if (String(newPassword).length < 6) {
    console.error('错误: 新密码长度至少 6 位')
    process.exit(1)
  }

  const normalized = String(email).trim().toLowerCase()
  const user = await prisma.user.findUnique({ where: { email: normalized } })
  if (!user) {
    console.error(`错误: 用户不存在: ${normalized}`)
    process.exit(1)
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(String(newPassword), 10), mustChangePassword: false },
  })
  console.log(`已重置 ${normalized} 的密码`)
}

main()
  .catch((e) => { console.error('重置失败:', e.message); process.exit(1) })
  .finally(() => prisma.$disconnect())
