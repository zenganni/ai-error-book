/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // 清爽浅蓝白主题配色
        canvas: '#F0F6FF',        // 页面背景（浅淡蓝）
        surface: '#FFFFFF',       // 卡片/侧边栏背景（纯白）
        muted: '#EFF6FF',         // 浅蓝强调卡片背景
        upload: '#DBEAFE',        // 上传区/选中态背景（浅蓝）
        line: '#E2E8F0',          // 边框/分割线（极浅蓝灰）
        primary: '#2563EB',       // 主强调色（明亮蓝）：主要按钮、选中菜单、高亮
        primaryDark: '#1D4ED8',   // 主色深色：悬停/链接文字
        ink: '#1E293B',           // 标题/主文字（深灰）
        sub: '#64748B',           // 次要描述文字（浅灰）
        tagPink: '#DBEAFE',       // 标签底色（浅蓝）
        success: '#16A34A',       // 成功文字（绿色）
        successBg: '#DCFCE7',     // 成功背景（淡绿）
      },
      fontFamily: {
        sans: ['"PingFang SC"', '"Microsoft YaHei"', '"Noto Sans CJK SC"', 'sans-serif'],
      },
      borderRadius: {
        'lg12': '12px',
      },
    },
  },
  plugins: [],
}
