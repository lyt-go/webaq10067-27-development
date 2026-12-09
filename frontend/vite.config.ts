import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

// 生产图册（desk.html）是独立于 Vue 工作台的原生页面，其沿线剖面脚本 profile.js
// 通过动态 import 真实传输。开发服务器对 /profile.js 的常规 JS 转换会追加
// sourceMappingURL，使“当时真实字节”与仓库内脚本字节不一致。这里把该原生脚本
// 作为静态资源按磁盘原样传输，保证脚本预算凭证的字节/SHA-256 回执可复算。
function rawAtlasProfileScript(): Plugin {
  return {
    name: 'raw-atlas-profile-script',
    configureServer(server) {
      // 不使用路径挂载：connect 挂载会改写 req.url，这里在根中间件里按完整路径判断，
      // 并抢在 Vite 的 JS 转换中间件之前直接返回磁盘原始字节。
      server.middlewares.use((req, res, next) => {
        try {
          const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname
          if (pathname !== '/profile.js' || (req.method !== 'GET' && req.method !== 'HEAD')) {
            next()
            return
          }
          const file = join(server.config.root, 'profile.js')
          const data = readFileSync(file)
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache')
          res.setHeader('X-Atlas-Raw-Script', 'profile.js')
          res.statusCode = 200
          res.end(req.method === 'HEAD' ? undefined : data)
        } catch (error) {
          next(error as Error)
        }
      })
    },
  }
}

// 各页面从本地数据服务读取记录，入口位于 src/api/local-service.ts。
export default defineConfig({
  plugins: [vue(), rawAtlasProfileScript()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // 关掉自动打开页面：起服务时只打印地址，不拉起浏览器
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    rollupOptions: { input: { app: 'index.html', desk: 'desk.html' } },
    sourcemap: false,
  },
})
