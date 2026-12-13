import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vite 配置：开发环境将 /api 代理到后端服务（端口 3001）
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 开发期把 /api 透传给本地后端（端口统一 3001）
    // 同源代理，Cookie 会话不经第三方域，也不依赖 CORS 配置。
    proxy: {
      '/api': {
        target: 'http://localhost:3002',
        changeOrigin: true,
        // 后端不可达（连接失败/重启中）时统一返回 503，与真实业务 500 区分，
        // 供前端识别为"网络层/基础设施故障"并走 mock 降级
        configure(proxy) {
          proxy.on('error', (err, req, res) => {
            res.writeHead(503, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: '后端服务不可用' }))
          })
        },
      },
      // 上传图片静态资源（后端 /uploads 挂载）
      '/uploads': {
        target: 'http://localhost:3002',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('error', (err, req, res) => {
            res.writeHead(503, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ code: 'SERVICE_UNAVAILABLE', message: '后端服务不可用' }))
          })
        },
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // 手动分包：图表库单独成 chunk，利用浏览器缓存且不拖慢首屏
        manualChunks: {
          echarts: ['echarts'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
})
